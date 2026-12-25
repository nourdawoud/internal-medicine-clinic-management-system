package com.nabda.user.service;

import com.nabda.common.Db;
import com.nabda.common.exception.Problem;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Sign-in cookie and role checks. Every request reads the account again, so switching it off works at once. */
@Component
public class Auth implements HandlerInterceptor {
    /** Roles that may call a method. Without this annotation (or @Open) the call is refused. */
    @Retention(RetentionPolicy.RUNTIME) public @interface Allow { String[] value(); }
    @Retention(RetentionPolicy.RUNTIME) public @interface Open { }

    public record User(long id, String ssn, String username, String name, String firstName, String role) {
        public Map<String, Object> show() { return Map.of("id", id, "username", username, "name", name, "first_name", firstName, "role", role); }
    }

    public static String hash(String password) {
        if (password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72) throw new Problem("Use a password with 8 to 72 characters.");
        return PASSWORDS.encode(password);
    }

    private static final String COOKIE = "clinic_session";
    private static final int HOURS = 12;
    public static final BCryptPasswordEncoder PASSWORDS = new BCryptPasswordEncoder();
    /** Compared when the username is unknown, so both cases take the same time. */
    private static final String NO_HASH = PASSWORDS.encode("no such account");
    private final Db db;
    private final byte[] secret;
    private final boolean secure;
    private final Map<String, long[]> failures = new ConcurrentHashMap<>();

    public Auth(Db db, @Value("${clinic.secret}") String secret, @Value("${clinic.cookie-secure}") boolean secure) {
        this.db = db;
        this.secure = secure;
        if (secret.length() < 32) {
            if (secure) throw new IllegalStateException("Set SESSION_SECRET to at least 32 random characters.");
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            this.secret = random;
        } else this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod method)) return true;
        // Other websites cannot add this header, so they cannot send actions with the user's cookie.
        if (!request.getMethod().equals("GET") && !"1".equals(request.getHeader("X-Clinic"))) throw new Problem(403, "This request is not allowed.");
        User user = read(request);
        request.setAttribute("user", user);
        if (method.hasMethodAnnotation(Open.class)) return true;
        Allow allow = method.getMethodAnnotation(Allow.class);
        if (allow == null) allow = method.getBeanType().getAnnotation(Allow.class);
        if (user == null) throw new Problem(401, "Sign in to continue.");
        if (allow == null || !(List.of(allow.value()).contains(user.role()) || List.of(allow.value()).contains("any"))) throw new Problem(403, "Your account cannot do this.");
        return true;
    }

    public User login(String username, String password, String address) {
        String name = username.toLowerCase(), key = name + "|" + address;
        long now = Instant.now().getEpochSecond();
        long[] f = failures.get(key);
        if (f != null && f[0] >= 8 && now - f[1] < 600) throw new Problem(429, "Too many attempts. Wait 10 minutes and try again.");
        // a username belongs to one person, but a family can share an email, so the password decides
        var rows = db.q("select u.user_id, u.password_hash from user_account u join person p on p.ssn = u.ssn where u.username = ? or lower(p.email) = ? order by u.username = ? desc, u.user_id limit 5", name, name, name);
        var row = rows.stream().filter(r -> PASSWORDS.matches(password, (String) r.get("password_hash"))).findFirst().orElse(null);
        if (rows.isEmpty()) PASSWORDS.matches(password, NO_HASH);
        if (row == null) {
            if (failures.size() > 10000) failures.clear();
            failures.merge(key, new long[] {1, now}, (a, b) -> new long[] {now - a[1] < 600 ? a[0] + 1 : 1, now});
            throw new Problem(401, "The email, username or password is not correct.");
        }
        failures.remove(key);
        User u = load(((Number) row.get("user_id")).longValue(), null);
        if (u == null) throw new Problem(403, "This account is switched off. Ask an administrator.");
        return u;
    }

    /** Asks for the current password again before it is changed. Wrong attempts count as failed sign-ins. */
    public void check(User u, String password, String address) {
        try {
            if (login(u.username(), password, address).id() != u.id()) throw new Problem(401, "");
        } catch (Problem e) {
            throw e.status == 401 ? new Problem("The current password is not correct.") : e;
        }
    }

    public User load(long id, String role) {
        var r = db.one("""
            select u.user_id, u.ssn, u.username, p.first_name, concat(p.first_name, ' ', p.last_name) name, r.role
            from user_account u join person p on p.ssn = u.ssn join person_role r on r.ssn = p.ssn
            where u.user_id = ? and u.is_active = 1 and r.role = coalesce(?, r.role) limit 1""", id, role);
        return r == null ? null : new User(id, (String) r.get("ssn"), (String) r.get("username"), (String) r.get("name"), (String) r.get("first_name"), (String) r.get("role"));
    }

    public void start(HttpServletResponse response, User u) {
        String data = u.id() + "." + u.role() + "." + (Instant.now().getEpochSecond() + HOURS * 3600L);
        cookie(response, data + "." + sign(data, u.id()), HOURS * 3600);
    }

    public void end(HttpServletResponse response) { cookie(response, "", 0); }

    private void cookie(HttpServletResponse response, String value, int seconds) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(COOKIE, value).httpOnly(true).secure(secure).sameSite("Strict").path("/").maxAge(seconds).build().toString());
    }

    private User read(HttpServletRequest request) {
        if (request.getCookies() == null) return null;
        for (Cookie c : request.getCookies()) {
            if (!c.getName().equals(COOKIE)) continue;
            String[] p = c.getValue().split("\\.");
            if (p.length != 4) return null;
            String data = p[0] + "." + p[1] + "." + p[2];
            if (!p[0].matches("[0-9]{1,9}") || !p[2].matches("[0-9]{1,12}")) return null;
            long id = Long.parseLong(p[0]);
            if (!MessageDigest.isEqual(sign(data, id).getBytes(StandardCharsets.UTF_8), p[3].getBytes(StandardCharsets.UTF_8))) return null;
            if (Long.parseLong(p[2]) < Instant.now().getEpochSecond()) return null;
            // a user may have become a patient since this cookie was made
            return load(id, p[1].equals("user") ? null : p[1]);
        }
        return null;
    }

    /** The password hash is part of the signature, so a new password ends every older session. */
    private String sign(String data, long id) {
        var account = db.one("select password_hash from user_account where user_id = ?", id);
        String signed = data + "." + (account == null ? "" : account.get("password_hash"));
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(signed.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    @Configuration
    public static class Web implements WebMvcConfigurer {
        private final Auth auth;
        Web(Auth auth) { this.auth = auth; }
        @Override public void addInterceptors(InterceptorRegistry registry) { registry.addInterceptor(auth).addPathPatterns("/api/**"); }
    }
}

package com.nabda.common;

import com.nabda.common.exception.Problem;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** Reads and checks the values sent by the website. */
public record Req(Map<String, Object> body) {
    public static Req of(Map<String, Object> body) { return new Req(body == null ? Map.of() : body); }

    /** Text without outer spaces, or null when empty. */
    public String text(String key) {
        Object v = body.get(key);
        if (v == null) return null;
        if (v instanceof Map || v instanceof List) throw new Problem("Check " + label(key) + ".");
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    public String need(String key) {
        String s = text(key);
        if (s == null) throw new Problem("Fill in " + label(key) + ".");
        return s;
    }

    public BigDecimal number(String key) {
        try {
            return new BigDecimal(need(key));
        } catch (NumberFormatException e) {
            throw new Problem("Enter a number for " + label(key) + ".");
        }
    }

    public int whole(String key) {
        try {
            return number(key).intValueExact();
        } catch (ArithmeticException e) {
            throw new Problem("Enter a whole number for " + label(key) + ".");
        }
    }

    public Integer wholeOrNull(String key) { return text(key) == null ? null : whole(key); }

    public String date(String key) {
        try {
            return LocalDate.parse(need(key)).toString();
        } catch (java.time.DateTimeException e) {
            throw new Problem("Enter a valid date for " + label(key) + ".");
        }
    }

    public String dateOrNull(String key) { return text(key) == null ? null : date(key); }

    public String time(String key) {
        try {
            return LocalDateTime.parse(need(key).replace(' ', 'T')).format(Db.MINUTE);
        } catch (java.time.DateTimeException e) {
            throw new Problem("Enter a valid time for " + label(key) + ".");
        }
    }

    public String oneOf(String key, String... allowed) {
        String s = need(key);
        if (!List.of(allowed).contains(s)) throw new Problem("Choose a valid " + label(key) + ".");
        return s;
    }

    public static String label(String key) { return key.replace('_', ' ').replace("ssn", "SSN"); }
}

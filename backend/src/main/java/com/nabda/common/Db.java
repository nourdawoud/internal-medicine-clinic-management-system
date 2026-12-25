package com.nabda.common;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.exception.Problem;
import java.math.BigDecimal;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Small helper around JdbcTemplate. Values are always sent as parameters, never joined into the SQL. */
@Component
public class Db {
    public static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    public final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate named;
    private final PlatformTransactionManager transactions;
    private final ZoneId zone;

    public Db(JdbcTemplate jdbc, PlatformTransactionManager transactions, @Value("${clinic.zone}") String zone) {
        this.jdbc = jdbc;
        this.named = new NamedParameterJdbcTemplate(jdbc);
        this.transactions = transactions;
        this.zone = ZoneId.of(zone);
    }

    /** ClinicService time, so the result does not depend on where the server runs. */
    public LocalDateTime clock() { return LocalDateTime.now(zone); }
    public String now() { return clock().format(MINUTE); }
    public String today() { return clock().toLocalDate().toString(); }

    private static final RowMapper<Map<String, Object>> ROW = (rs, n) -> {
        var row = new LinkedHashMap<String, Object>();
        var meta = rs.getMetaData();
        for (int i = 1; i <= meta.getColumnCount(); i++) row.put(meta.getColumnLabel(i), plain(rs.getObject(i)));
        return row;
    };

    private static Object plain(Object v) {
        return switch (v) {
            case null -> null;
            case LocalDateTime t -> t.format(MINUTE);
            case java.sql.Timestamp t -> t.toLocalDateTime().format(MINUTE);
            case java.sql.Date d -> d.toLocalDate().toString();
            case LocalDate d -> d.toString();
            case java.sql.Time t -> t.toLocalTime().toString();
            case java.time.LocalTime t -> t.toString();
            case BigDecimal b -> b.stripTrailingZeros().scale() <= 0 ? (Object) b.longValue() : (Object) b.doubleValue();
            default -> v;
        };
    }

    public List<Map<String, Object>> q(String sql, Object... p) { return jdbc.query(sql, ROW, p); }
    public List<Map<String, Object>> qNamed(String sql, Map<String, ?> p) { return named.query(sql, p, ROW); }
    public int run(String sql, Object... p) { return jdbc.update(sql, p); }
    public long count(String sql, Object... p) { return jdbc.queryForObject(sql, Long.class, p); }

    /** The first row, or null. */
    public Map<String, Object> one(String sql, Object... p) {
        var rows = q(sql, p);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public Map<String, Object> must(String missing, String sql, Object... p) {
        var row = one(sql, p);
        if (row == null) throw new Problem(404, missing);
        return row;
    }

    /** insert("person", "ssn", x, "first_name", y ...) returns the new number, or 0 when the key is not a number. */
    public long insert(String table, Object... pairs) {
        var cols = new ArrayList<String>();
        var values = new ArrayList<Object>();
        for (int i = 0; i < pairs.length; i += 2) {
            cols.add((String) pairs[i]);
            values.add("".equals(pairs[i + 1]) ? null : pairs[i + 1]);
        }
        String sql = "insert into " + table + " (" + String.join(", ", cols) + ") values (" + "?, ".repeat(cols.size() - 1) + "?)";
        var key = new GeneratedKeyHolder();
        jdbc.update(c -> {
            var st = c.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < values.size(); i++) st.setObject(i + 1, values.get(i));
            return st;
        }, key);
        return key.getKeyList().isEmpty() || key.getKey() == null ? 0 : key.getKey().longValue();
    }

    public <T> T tx(Supplier<T> work) { return new TransactionTemplate(transactions).execute(s -> work.get()); }

    /** Runs the work, then undoes it. Used by the rule checks. */
    public void dryRun(Runnable work) {
        new TransactionTemplate(transactions).executeWithoutResult(s -> {
            s.setRollbackOnly();
            work.run();
        });
    }

    /** Locks one row until the transaction ends, so two people cannot take the same time at once. */
    public void lock(String table, String key, Object value) {
        if (q("select 1 from " + table + " where " + key + " = ? for update", value).isEmpty()) throw new Problem(404, "This record no longer exists.");
    }
}

package com.nabda.admin.service;


import java.util.List;

/** The administrator's reports. The website shows this SQL next to the result. */
public final class Reports {
    public record Report(String title, String text, String sql, String label, String value) { }

    private Reports() { }

    public static final List<Report> ALL = List.of(
        new Report("Appointments by doctor", "Which doctors are busiest, and how often visits are cancelled.", """
            select concat(p.first_name, ' ', p.last_name) as doctor, d.specialty,
              count(a.appointment_id) as appointments,
              coalesce(sum(a.status = 'completed'), 0) as completed, coalesce(sum(a.status = 'cancelled'), 0) as cancelled
            from doctor d
            join person p on p.ssn = d.ssn
            left join appointment a on a.doctor_ssn = d.ssn and date(a.start_time) between :from and :to
            group by d.ssn
            order by appointments desc""", "doctor", "appointments"),
        new Report("Bills by payment type", "What was paid by cash, card and insurance, after refunds.", """
            select y.method as payment_type, count(*) as payments, sum(y.amount) as paid,
              coalesce(sum(f.refunded), 0) as refunded, sum(y.amount) - coalesce(sum(f.refunded), 0) as kept
            from payment_detail y
            join appointment a on a.appointment_id = y.appointment_id
            left join (select payment_id, sum(refund_amount) as refunded from refund
                       where refund_status = 'processed' group by payment_id) f on f.payment_id = y.payment_id
            where y.status in ('paid', 'refunded') and date(a.start_time) between :from and :to
            group by y.method
            order by kept desc""", "payment_type", "kept"),
        new Report("Admissions by doctor", "Stays that started in this period and how long they lasted.", """
            select concat(p.first_name, ' ', p.last_name) as doctor, count(*) as stays,
              sum(m.discharge_date is null) as still_admitted,
              round(avg(datediff(coalesce(m.discharge_date, curdate()), m.admission_date)), 1) as average_days
            from admission m
            join person p on p.ssn = m.admitting_doctor_ssn
            where date(m.admission_date) between :from and :to
            group by m.admitting_doctor_ssn
            order by stays desc""", "doctor", "stays"),
        new Report("Room allocation", "How often each room was reserved.", """
            select r.room_no, l.building, r.room_type, count(v.reservation_id) as reservations,
              round(coalesce(sum(timestampdiff(minute, v.start_time, v.end_time)), 0) / 60, 1) as reserved_hours
            from room r
            join department_location l on l.location_id = r.location_id
            left join room_reservation v on v.room_id = r.room_id and v.status = 'active'
              and date(v.start_time) between :from and :to
            group by r.room_id
            order by reservations desc""", "room_no", "reservations"),
        new Report("Doctor and patient activity", "Patients with the most planned hours a week.", """
            select concat(pp.first_name, ' ', pp.last_name) as patient, count(distinct t.doctor_ssn) as doctors,
              sum(t.weekly_hours) as weekly_hours
            from treatment_relationship t
            join person pp on pp.ssn = t.patient_ssn
            where t.start_date <= :to and (t.end_date is null or t.end_date >= :from)
            group by t.patient_ssn
            having sum(t.weekly_hours) >= 1
            order by weekly_hours desc""", "patient", "weekly_hours"),
        new Report("Prescriptions by medicine", "The most prescribed medicines and insurance decisions.", """
            select concat(m.generic_name, ' ', m.strength) as medicine, count(*) as prescribed,
              sum(coalesce(v.status = 'approved', 0)) as approved, sum(coalesce(v.status = 'rejected', 0)) as rejected,
              sum(coalesce(v.status = 'pending', 0)) as pending
            from prescription_item i
            join prescription r on r.prescription_id = i.prescription_id
            join medication m on m.medication_id = i.medication_id
            left join prescription_approval v on v.prescription_id = r.prescription_id
            where r.prescribed_date between :from and :to
            group by m.medication_id
            order by prescribed desc""", "medicine", "prescribed"),
        new Report("Activity by building", "Appointments and patients seen in each building.", """
            select l.building, count(a.appointment_id) as appointments, count(distinct a.patient_ssn) as patients
            from department_location l
            left join appointment a on a.location_id = l.location_id and a.status <> 'cancelled'
              and date(a.start_time) between :from and :to
            group by l.location_id
            order by appointments desc""", "building", "appointments"),
        new Report("Patients never admitted", "Patients with no hospital stay at any time.", """
            select pt.patient_no, concat(p.first_name, ' ', p.last_name) as patient
            from patient pt
            join person p on p.ssn = pt.ssn
            where not exists (select 1 from admission m where m.patient_ssn = pt.ssn)
            order by pt.patient_no""", null, null));
}

//! Free time from a list of busy spans. Pure logic, no I/O.

use chrono::{DateTime, Datelike, Duration, FixedOffset, NaiveTime, TimeZone, Utc, Weekday};

pub type Span = (DateTime<Utc>, DateTime<Utc>);

pub struct FreeParams {
    pub from: DateTime<Utc>,
    pub to: DateTime<Utc>,
    pub duration: Duration,
    /// Working hours in the time zone `offset`.
    pub work_start: NaiveTime,
    pub work_end: NaiveTime,
    pub offset: FixedOffset,
    pub weekends: bool,
    pub max_results: usize,
}

/// "HH:MM" to a time of day.
pub fn parse_hhmm(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M").ok()
}

/// Sorts the spans and joins the ones that touch or overlap. Spans without length are dropped.
pub fn merge(busy: &[Span]) -> Vec<Span> {
    let mut spans: Vec<Span> = busy.iter().copied().filter(|(s, e)| e > s).collect();
    spans.sort();
    let mut out: Vec<Span> = Vec::new();
    for (s, e) in spans {
        match out.last_mut() {
            Some(last) if s <= last.1 => last.1 = last.1.max(e),
            _ => out.push((s, e)),
        }
    }
    out
}

/// The free slots inside the working hours of each day, oldest first.
pub fn free_slots(busy: &[Span], p: &FreeParams) -> Vec<Span> {
    let busy = merge(busy);
    let mut out = Vec::new();
    if p.to <= p.from || p.work_end <= p.work_start {
        return out;
    }
    let mut day = p.from.with_timezone(&p.offset).date_naive();
    let last = p.to.with_timezone(&p.offset).date_naive();
    while day <= last && out.len() < p.max_results {
        let weekend = matches!(day.weekday(), Weekday::Sat | Weekday::Sun);
        if p.weekends || !weekend {
            let start = p.offset.from_local_datetime(&day.and_time(p.work_start)).single();
            let end = p.offset.from_local_datetime(&day.and_time(p.work_end)).single();
            if let (Some(start), Some(end)) = (start, end) {
                let win_start = start.with_timezone(&Utc).max(p.from);
                let win_end = end.with_timezone(&Utc).min(p.to);
                gaps(&busy, win_start, win_end, p, &mut out);
            }
        }
        day = match day.succ_opt() {
            Some(d) => d,
            None => break,
        };
    }
    out.truncate(p.max_results);
    out
}

fn gaps(busy: &[Span], start: DateTime<Utc>, end: DateTime<Utc>, p: &FreeParams, out: &mut Vec<Span>) {
    if end <= start {
        return;
    }
    let mut cursor = start;
    for &(bs, be) in busy {
        if be <= cursor || bs >= end {
            continue;
        }
        if bs - cursor >= p.duration {
            out.push((cursor, bs));
        }
        cursor = cursor.max(be);
        if cursor >= end {
            return;
        }
    }
    if end - cursor >= p.duration {
        out.push((cursor, end));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(day: u32, h: u32, m: u32) -> DateTime<Utc> {
        // 2026-12-14 is a Monday.
        Utc.with_ymd_and_hms(2026, 12, day, h, m, 0).unwrap()
    }

    fn params(from: DateTime<Utc>, to: DateTime<Utc>) -> FreeParams {
        FreeParams {
            from,
            to,
            duration: Duration::minutes(30),
            work_start: NaiveTime::from_hms_opt(9, 0, 0).unwrap(),
            work_end: NaiveTime::from_hms_opt(17, 0, 0).unwrap(),
            offset: FixedOffset::east_opt(0).unwrap(),
            weekends: false,
            max_results: 50,
        }
    }

    #[test]
    fn merge_joins_overlapping_and_touching_spans() {
        let m = merge(&[
            (at(14, 10, 0), at(14, 11, 0)),
            (at(14, 9, 0), at(14, 10, 0)),
            (at(14, 10, 30), at(14, 12, 0)),
            (at(14, 15, 0), at(14, 15, 0)),
        ]);
        assert_eq!(m, vec![(at(14, 9, 0), at(14, 12, 0))]);
    }

    #[test]
    fn an_empty_day_is_one_slot_of_working_hours() {
        let slots = free_slots(&[], &params(at(14, 0, 0), at(14, 23, 0)));
        assert_eq!(slots, vec![(at(14, 9, 0), at(14, 17, 0))]);
    }

    #[test]
    fn busy_spans_split_the_day() {
        let busy = [(at(14, 10, 0), at(14, 11, 0)), (at(14, 13, 0), at(14, 16, 45))];
        let slots = free_slots(&busy, &params(at(14, 0, 0), at(14, 23, 0)));
        assert_eq!(
            slots,
            vec![(at(14, 9, 0), at(14, 10, 0)), (at(14, 11, 0), at(14, 13, 0))]
        );
    }

    #[test]
    fn gaps_shorter_than_the_duration_are_dropped() {
        let busy = [(at(14, 9, 20), at(14, 17, 0))];
        assert!(free_slots(&busy, &params(at(14, 0, 0), at(14, 23, 0))).is_empty());
    }

    #[test]
    fn the_range_clips_the_working_hours() {
        let slots = free_slots(&[], &params(at(14, 12, 0), at(14, 13, 30)));
        assert_eq!(slots, vec![(at(14, 12, 0), at(14, 13, 30))]);
    }

    #[test]
    fn weekends_are_skipped_unless_asked() {
        // 2026-12-19 is a Saturday.
        let p = params(at(19, 0, 0), at(20, 23, 0));
        assert!(free_slots(&[], &p).is_empty());
        let p = FreeParams { weekends: true, ..p };
        assert_eq!(free_slots(&[], &p).len(), 2);
    }

    #[test]
    fn working_hours_follow_the_offset() {
        let p = FreeParams {
            offset: FixedOffset::east_opt(3600).unwrap(),
            ..params(at(14, 0, 0), at(14, 23, 0))
        };
        assert_eq!(free_slots(&[], &p), vec![(at(14, 8, 0), at(14, 16, 0))]);
    }

    #[test]
    fn several_days_and_the_result_limit() {
        let p = params(at(14, 0, 0), at(16, 23, 0));
        assert_eq!(free_slots(&[], &p).len(), 3);
        let p = FreeParams { max_results: 2, ..p };
        assert_eq!(free_slots(&[], &p).len(), 2);
    }

    #[test]
    fn bad_ranges_give_nothing() {
        assert!(free_slots(&[], &params(at(15, 0, 0), at(14, 0, 0))).is_empty());
        let p = FreeParams {
            work_end: NaiveTime::from_hms_opt(8, 0, 0).unwrap(),
            ..params(at(14, 0, 0), at(14, 23, 0))
        };
        assert!(free_slots(&[], &p).is_empty());
    }

    #[test]
    fn parse_hhmm_reads_times() {
        assert_eq!(parse_hhmm("09:30"), NaiveTime::from_hms_opt(9, 30, 0));
        assert!(parse_hhmm("9am").is_none());
    }
}

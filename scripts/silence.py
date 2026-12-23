"""A facility that stopped sending for a week: East Urgent Care, Monday 9 to Sunday 15 March 2026 (2026-12-23).

A weekly count that falls because a facility stopped reporting reads as a fall in illness. This seeds that: the
facility's visits that week happened, and the feed never received them. So data/visits.csv leaves them out, and
data/truth.csv keeps them, with received_in_feed 0; every other visit has 1. Their visit ids are a gap in the series.

The week is clear of everything else seeded: the 28 days CUSUM takes as its baseline, the norovirus outbreak (13 to 22
April) and the measles cluster (4 to 24 May).

Applied last, after every visit and diagnosis is drawn, so no other visit changes. make_visits.py calls it before
writing; run alone, it applies the same to the files as they stand, and a second run changes nothing:

python3 scripts/silence.py
"""
import csv, datetime as dt, os

FACILITY = 'East Urgent Care'
WEEK = (dt.date(2026, 3, 9), dt.date(2026, 3, 15))


def silent(visit):
    return visit['facility'] == FACILITY and WEEK[0].isoformat() <= visit['date'] <= WEEK[1].isoformat()


def apply(visits, truth):
    """The visits the feed received, and the truth with received_in_feed on every row."""
    dropped = {v['visit_id'] for v in visits if silent(v)}
    already = {t['visit_id'] for t in truth if t.get('received_in_feed') == '0' or t.get('received_in_feed') == 0}
    for t in truth:
        t['received_in_feed'] = 0 if t['visit_id'] in dropped | already else 1
    return [v for v in visits if v['visit_id'] not in dropped], truth


def main():
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
    def read(name):
        return list(csv.DictReader(open(os.path.join(data, name), newline='', encoding='utf-8')))
    visits, truth = apply(read('visits.csv'), read('truth.csv'))
    for name, rows in (('visits.csv', visits), ('truth.csv', truth)):
        with open(os.path.join(data, name), 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0]))
            w.writeheader(); w.writerows(rows)
    print(f'{len(visits)} visits received; {sum(1 for t in truth if t["received_in_feed"] == 0)} not, '
          f'{FACILITY} {WEEK[0]} to {WEEK[1]}')


if __name__ == '__main__':
    main()

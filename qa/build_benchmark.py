import csv, json
from pathlib import Path

out = Path('qa/artifacts')
out.mkdir(parents=True, exist_ok=True)

rows = []

def add(query, kind, expected, note=''):
    rows.append({
        'query': query,
        'query_type': kind,
        'expected_relevant': expected,
        'actual_result': 'No train-name/number search field exists; query cannot be submitted.' if kind not in ('station_alias', 'station_multilingual') else 'No station search/autocomplete field exists; manual free-text accepts any name without canonicalisation.',
        'relevant_rank': '',
        'top1': 'false',
        'top3': 'false',
        'top5': 'false',
        'wrong_auto_selection': 'false',
        'response_ms': '',
        'source': 'implementation inspection + live UI',
        'status': 'NOT IMPLEMENTED',
        'recommendation': note or 'Add train/station search with number, name, alias, typo and multilingual matching, then rank by direction and journey context.'
    })

trains = {
    'Chennai Mail': [
        'Chennai Mail','MGR Chennai Central Mail','MGR Central Mail','MGR mail','Chennai','Chennai mail train','Chennai mal','Chenai Mail','Chennnai Mail','chennai mai','chennai m','12602','Train 12602','1260','12602 mail','MAS Mail','Mangalore Chennai Mail','Mangaluru Chennai Mail','Chennai central train'],
    'Malabar Express': ['Malabar','Malabar Express','Malabar exp','malbar','malabar expres','malbr','Malabar train','16629','16630','1663','malabar to calicut','malabar to trivandrum'],
    'Maveli Express': ['Maveli','Maveli Express','Mavli','Mavely','Maveli exp','maveli train','16603','16604'],
    'Parasuram Express': ['Parasuram','Parasuram Express','Parashuram','Parshuram','Parsuram','parasram','parasuram exp','16649','16650'],
    'Ernad Express': ['Ernad','Eranad','Ernadu','Ernad Express','eranad exp','16605','16606'],
    'Netravati Express': ['Netravati','Netravathi','Nethravathi','Netravathy','Netrawati','Netravati Express','netra','16345','16346'],
    'Jan Shatabdi': ['Jan Shatabdi','Janshatabdi','Jan Shat','Janashatabdi','jan shatabdi exp','janshat','shatabdi','12075','12076','12081','12082'],
    'Vande Bharat': ['Vande Bharat','Vandhe Bharat','Vande Bharath','Vande','vandebharat','vande bhar','VB','VB train','vande to kozhikode','vande from kasargod','vande to trivandrum','20631','20632','20633','20634'],
    'Executive/Intercity': ['Executive','Executive Express','Kannur Executive','Alleppey Executive','Kannur Alappuzha','Intercity','Inter City','Kannur Intercity','Ernakulam Intercity','ekm kannur','16305','16306','16307','16308'],
    'Other trains': ['Mangala','Mangla','Mangala Express','12617','12618','West Coast','Westcoast','Westcost','west coast exp','22637','22638','Mangalore Express','Mangaluru Express','Chennai Superfast','Chennai SF','12685','12686'],
}
for name, queries in trains.items():
    for q in queries:
        add(q, 'train_name_or_number', name)

variants = [' Chennai Mail ','CHENNAI MAIL','chennai-mail','ChennaiMail','12602 Chennai','12602/12601','99999','00000','train','express','asdfghjkl','🚆 Chennai']
for q in variants:
    add(q, 'search_normalization', 'Chennai Mail / 12602 or honest empty result')

mal_train = ['ചെന്നൈ മെയിൽ','മലബാർ എക്സ്പ്രസ്','മാവേലി','പരശുറാം','ഏറനാട്','വന്ദേ ഭാരത്','ജനശതാബ്ദി','നേത്രാവതി','മലബാർ train','vande ട്രെയിൻ']
for q in mal_train:
    add(q, 'malayalam_train', 'Matching Malayalam train name')
for q in ['train miss aayi','malabar miss aayi','chennai mail kittiyilla','train poyi','train late aanu','kozhikode pokanam','kannur ninn kozhikode','ekm ninn train undo','next train eppo','train vannilla','metro miss aayi','bus kittiyilla']:
    add(q, 'manglish_natural_language', 'Relevant train or recovery intent')
for q in ['I missed Chennai Mail.','I missed the Malabar.','My train left without me.','My 3 PM train is gone.',"I don't remember the train name.",'I need to get to Kozhikode.','I am at Kannur station and missed my train.',"My train hasn't arrived.",'I think my train is delayed.','Is there another train to Calicut?','Can I still catch the Vande Bharat?','I need to reach home before 8.','I missed the train, what do I do now?']:
    add(q, 'english_natural_language', 'Relevant recovery or search result')

stations = {
    'Kozhikode': ('CLT',['Calicut','Kozhikode','Kozhikkode','Calicut Main']),
    'Kasaragod': ('KGQ',['Kasargod','Kasaragod','Kasargode']),
    'Kannur': ('CAN',['Kannur','Cannanore','Kannanur']),
    'Ernakulam Junction': ('ERS',['Ernakulam South','Ernakulam Jn','EKM South']),
    'Ernakulam Town': ('ERN',['Ernakulam North','Ernakulam Town','EKM North']),
    'Shoranur Junction': ('SRR',['Shoranur','Shornur','Shoranur Jn']),
    'Thrissur': ('TCR',['Trichur','Trissur','Thrissur']),
    'Aluva': ('AWY',['Aluva','Alwaye','Alway']),
    'Thiruvananthapuram Central': ('TVC',['Trivandrum','TVM Central','Thiruvananthapuram']),
    'Palakkad Junction': ('PGT',['Palghat','Palakkad','Palakkad Jn']),
    'Alappuzha': ('ALLP',['Alleppey','Alappuzha','Aleppey']),
    'Kottayam': ('KTYM',['Kottayam','Kotayam']),
    'Mangaluru Central': ('MAQ',['Mangalore','Mangaluru','Mangalore Central']),
    'Mangaluru Junction': ('MAJN',['Mangalore Jn','Mangaluru Junction']),
    'MGR Chennai Central': ('MAS',['Chennai Central','Madras Central','MGR Central']),
    'Chennai Egmore': ('MS',['Egmore','Chennai Egmore']),
    'Tirur': ('TIR',['Tirur','Thirur']),
    'Vadakara': ('BDJ',['Vadakara','Vatakara','Badagara']),
    'Payyoli': ('PYOL',['Payyoli','Payoli']),
    'Kanhangad': ('KZE',['Kanhangad','Kanjangad']),
    'Thalassery': ('TLY',['Thalassery','Tellicherry']),
    'Kollam Junction': ('QLN',['Kollam','Quilon']),
}
for name, (code, aliases) in stations.items():
    for q in aliases:
        add(q, 'station_alias', f'{name} ({code})', 'Add station lookup/autocomplete with alias and city handling; never silently choose between similarly named stations.')
for q in ['കോഴിക്കോട്','കാസർഗോഡ്','കണ്ണൂർ','എറണാകുളം','ഷൊർണൂർ','പാലക്കാട്','തിരുവനന്തപുരം','ആലപ്പുഴ','തൃശ്ശൂർ','ആലുവ']:
    add(q, 'station_multilingual', 'Matching Kerala station', 'Add Malayalam station matching with a canonical station chooser.')

for i, row in enumerate(rows, 1):
    row['case_id'] = f'SRCH-{i:03d}'
    row['unique_test'] = 'true'

fieldnames = ['case_id','query','query_type','expected_relevant','actual_result','relevant_rank','top1','top3','top5','wrong_auto_selection','response_ms','source','status','recommendation','unique_test']
with open(out / 'search-benchmark.csv', 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=fieldnames)
    w.writeheader(); w.writerows(rows)

counts = {}
for r in rows:
    counts[r['query_type']] = counts.get(r['query_type'], 0) + 1
summary = {
    'generated_at': '2026-12-12T20:15:00+05:30',
    'total_cases': len(rows),
    'by_type': counts,
    'executable_cases': 0,
    'passed': 0,
    'failed': 0,
    'not_implemented': len(rows),
    'blocked': 0,
    'exact_match_accuracy': 'Not measurable: train search absent',
    'partial_name_success_rate': 'Not measurable: train search absent',
    'typo_tolerance': 'Not measurable: train search absent',
    'alias_recognition': 'Not measurable: train search absent',
    'train_number_resolution': 'Not measurable: train search absent',
    'malayalam_support': 'Not implemented',
    'manglish_support': 'Not implemented',
    'ambiguous_query_handling': 'Not implemented',
    'wrong_direction_selection_rate': 'Not measurable: no ranking exists',
    'empty_result_frequency': 'Not measurable: no query can be submitted',
    'station_autocomplete': 'Not implemented',
}
(out / 'search-benchmark-summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(summary, ensure_ascii=False, indent=2))

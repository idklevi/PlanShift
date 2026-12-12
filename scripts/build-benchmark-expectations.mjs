#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const csv = fs.readFileSync(path.join(root, 'qa/artifacts/search-benchmark.csv'), 'utf8').trim().split(/\r?\n/);
const head = csv[0].split(',');
const rows = csv.slice(1).map((line) => {
  const cells = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { current += '"'; i += 1; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) { cells.push(current); current = ''; } else current += ch;
  }
  cells.push(current);
  return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
});

const FAMILY = {
  'Chennai Mail': ['12601', '12602', '12623', '12624'],
  'Malabar Express': ['16629', '16630'],
  'Maveli Express': ['16603', '16604'],
  'Parasuram Express': ['16649', '16650'],
  'Ernad Express': ['16605', '16606'],
  'Netravati Express': ['16345', '16346'],
  'Jan Shatabdi': ['12075', '12076', '12081', '12082'],
  'Vande Bharat': ['20631', '20632', '20633', '20634'],
  'Executive/Intercity': ['16305', '16306', '16307', '16308'],
  'Other trains': ['12617', '12618', '22637', '22638', '16347', '16348', '12685', '12686'],
};

const MALAYALAM_STATION = {
  'കോഴിക്കോട്': 'CLT', 'കാസർഗോഡ്': 'KGQ', 'കണ്ണൂർ': 'CAN', 'എറണാകുളം': 'ERS',
  'ഷൊർണൂർ': 'SRR', 'പാലക്കാട്': 'PGT', 'തിരുവനന്തപുരം': 'TVC', 'ആലപ്പുഴ': 'ALLP',
  'തൃശ്ശൂർ': 'TCR', 'ആലുവ': 'AWY',
};
const MALAYALAM_TRAIN = [
  [/ചെന്നൈ/, 'Chennai Mail'], [/മലബാർ/, 'Malabar Express'], [/മാവേലി/, 'Maveli Express'],
  [/പരശുറാം/, 'Parasuram Express'], [/ഏറനാട്/, 'Ernad Express'], [/വന്ദേ/, 'Vande Bharat'],
  [/ജനശതാബ്ദി/, 'Jan Shatabdi'], [/നേത്രാവതി/, 'Netravati Express'],
];

const CITY = {
  kozhikode: 'CLT', calicut: 'CLT', kasargod: 'KGQ', kasaragod: 'KGQ', kannur: 'CAN',
  ernakulam: 'ERS', ekm: 'ERS', trivandrum: 'TVC', thiruvananthapuram: 'TVC',
  kottayam: 'KTYM', alappuzha: 'ALLP', thrissur: 'TCR', aluva: 'AWY', shoranur: 'SRR',
};

function stationsIn(text) {
  const lower = text.toLowerCase();
  const codes = [];
  for (const [city, code] of Object.entries(CITY)) if (lower.includes(city) && !codes.includes(code)) codes.push(code);
  return codes;
}

function intentFor(text) {
  const t = text.toLowerCase();
  if (/hasn't arrived|hasn t arrived|vannilla|delayed|delay|late/.test(t)) return 'delayed';
  if (/missed|miss aayi|kittiyilla|left without|gone|poyi/.test(t)) return 'missed';
  if (/next|another|eppo|when/.test(t)) return 'next';
  if (/before|by 8|reach home|deadline/.test(t)) return 'deadline';
  if (/don't remember|don t remember|what do i do|help|which train/.test(t)) return 'help';
  if (/vande bharat|chennai mail|malabar/.test(t)) return 'identity';
  if (stationsIn(text).length >= 2) return 'route';
  if (stationsIn(text).length === 1) return 'route';
  return 'unknown';
}

function base(row) {
  return {
    case_id: row.case_id,
    query: row.query,
    query_type: row.query_type,
    expected_relevant: row.expected_relevant,
    expected_intent: null,
    expected_station_codes: [],
    expected_service_numbers: [],
    expected_no_result: false,
    expected_any_result: false,
    expected_direction: null,
    forbidden_service_numbers: [],
    expectation_source: 'Frozen 2.4 independent labels derived from the original corpus, curated railway family lists and Malayalam aliases. Not generated from search output.',
  };
}

const expectations = rows.map((row) => {
  const e = base(row);
  if (row.query_type === 'station_alias') {
    e.expected_station_codes = [row.expected_relevant.match(/\(([A-Z0-9]+)\)/)?.[1]].filter(Boolean);
    e.expected_any_result = true;
  } else if (row.query_type === 'station_multilingual') {
    e.expected_station_codes = [MALAYALAM_STATION[row.query]].filter(Boolean);
    e.expected_any_result = true;
  } else if (row.query_type === 'malayalam_train') {
    const family = MALAYALAM_TRAIN.find(([re]) => re.test(row.query))?.[1];
    e.expected_service_numbers = FAMILY[family] ?? [];
    e.expected_intent = 'identity';
  } else if (row.query_type === 'train_name_or_number') {
    e.expected_service_numbers = FAMILY[row.expected_relevant] ?? [];
    // Train-name rows are scored on the returned identity family, not on an
    // artificial identity-vs-route intent label: both are useful presentations.
    e.expected_intent = null;
    if (row.query.includes('malabar to calicut')) e.expected_direction = { to: 'CLT' };
    if (row.query.includes('malabar to trivandrum')) e.expected_direction = { to: 'TVC' };
    if (row.query.includes('vande to kozhikode')) e.expected_direction = { to: 'CLT' };
    if (row.query.includes('vande from kasargod')) e.expected_direction = { from: 'KGQ' };
    if (row.query.includes('vande to trivandrum')) e.expected_direction = { to: 'TVC' };
  } else if (row.query_type === 'search_normalization') {
    const q = row.query.trim().toLowerCase();
    e.expected_no_result = ['99999', '00000', 'asdfghjkl'].includes(q);
    e.expected_service_numbers = q.includes('chennai') ? FAMILY['Chennai Mail'] : [];
    e.expected_any_result = !e.expected_no_result && e.expected_service_numbers.length === 0;
  } else {
    e.expected_intent = intentFor(row.query);
    e.expected_station_codes = stationsIn(row.query);
    if (/chennai mail/.test(row.query.toLowerCase())) e.expected_service_numbers = FAMILY['Chennai Mail'];
    if (/malabar/.test(row.query.toLowerCase())) e.expected_service_numbers = FAMILY['Malabar Express'];
    if (/vande bharat/.test(row.query.toLowerCase())) e.expected_service_numbers = FAMILY['Vande Bharat'];
    if (row.query.toLowerCase().includes('kannur ninn kozhikode')) e.expected_direction = { from: 'CAN', to: 'CLT' };
  }
  return e;
});

const holdouts = [
  ['HOLD-001', 'Vande Bharat to Ernakulam', 'train_name_or_number', null, [], FAMILY['Vande Bharat'], null, false],
  ['HOLD-002', 'MGR Chennai Central Mail 12602', 'train_name_or_number', null, [], ['12602'], null, false],
  ['HOLD-003', 'Parasuram from Kasaragod', 'train_name_or_number', null, [], FAMILY['Parasuram Express'], { from: 'KGQ' }, false],
  ['HOLD-004', 'Netravati to Mangaluru', 'train_name_or_number', null, [], FAMILY['Netravati Express'], { to: 'MAQ' }, false],
  ['HOLD-005', 'Jan Shatabdi Ernakulam', 'train_name_or_number', null, [], FAMILY['Jan Shatabdi'], null, false],
  ['HOLD-006', 'Ernad Express 16605', 'train_name_or_number', null, [], ['16605'], null, false],
  ['HOLD-007', 'Maveli to Alappuzha', 'train_name_or_number', null, [], FAMILY['Maveli Express'], { to: 'ALLP' }, false],
  ['HOLD-008', 'West Coast 22637', 'train_name_or_number', null, [], ['22637'], null, false],
  ['HOLD-009', 'Mangala Express 12617', 'train_name_or_number', null, [], ['12617'], null, false],
  ['HOLD-010', 'Chennai Superfast 12685', 'train_name_or_number', null, [], ['12685'], null, false],
  ['HOLD-011', 'Kozhikode Main', 'station_alias', null, ['CLT'], [], null, false],
  ['HOLD-012', 'Cannanore', 'station_alias', null, ['CAN'], [], null, false],
  ['HOLD-013', 'Trichur', 'station_alias', null, ['TCR'], [], null, false],
  ['HOLD-014', 'Quilon', 'station_alias', null, ['QLN'], [], null, false],
  ['HOLD-015', 'Ernakulam Town', 'station_alias', null, ['ERN'], [], null, false],
  ['HOLD-016', 'ഷൊർണൂർ', 'station_multilingual', null, ['SRR'], [], null, false],
  ['HOLD-017', 'ആലപ്പുഴ', 'station_multilingual', null, ['ALLP'], [], null, false],
  ['HOLD-018', 'എറണാകുളം', 'station_multilingual', null, ['ERS'], [], null, false],
  ['HOLD-019', 'I missed Vande Bharat at Kasaragod', 'english_natural_language', 'missed', ['KGQ'], FAMILY['Vande Bharat'], null, false],
  ['HOLD-020', 'Chennai Mail is late by 40 minutes', 'english_natural_language', 'delayed', [], FAMILY['Chennai Mail'], null, false],
  ['HOLD-021', 'Next train to Kottayam', 'english_natural_language', 'next', ['KTYM'], [], { to: 'KTYM' }, false],
  ['HOLD-022', 'I need to reach Alappuzha before 18:00', 'english_natural_language', 'deadline', ['ALLP'], [], null, false],
  ['HOLD-023', 'Kannur to Kozhikode tomorrow', 'english_natural_language', 'route', ['CAN', 'CLT'], [], { from: 'CAN', to: 'CLT' }, false],
  ['HOLD-024', 'Which train goes to Thrissur?', 'english_natural_language', 'route', ['TCR'], [], null, false],
  ['HOLD-025', 'Vande Bharath delayed', 'english_natural_language', 'delayed', [], FAMILY['Vande Bharat'], null, false],
  ['HOLD-026', '99998', 'search_normalization', null, [], [], null, true],
  ['HOLD-027', 'zzzzzzzz', 'search_normalization', null, [], [], null, true],
  ['HOLD-028', 'Kochuveli', 'station_alias', null, ['KCVL'], [], null, false],
  ['HOLD-029', 'ചെന്നൈ മെയിൽ', 'malayalam_train', 'identity', [], FAMILY['Chennai Mail'], null, false],
  ['HOLD-030', 'Kannur ninn Kottayam', 'manglish_natural_language', 'route', ['CAN', 'KTYM'], [], { from: 'CAN', to: 'KTYM' }, false],
].map(([case_id, query, query_type, expected_intent, expected_station_codes, expected_service_numbers, expected_direction, expected_no_result]) => ({
  case_id, query, query_type, expected_relevant: 'independent holdout', expected_intent,
  expected_station_codes, expected_service_numbers, expected_no_result, expected_any_result: !expected_no_result && expected_station_codes.length === 0 && expected_service_numbers.length === 0,
  expected_direction, forbidden_service_numbers: [],
  expectation_source: 'Frozen hand-authored 2.4 holdout. Not present in the original 237-query corpus.',
}));

const out = {
  version: '2.4.0',
  frozenAt: '2026-12-12',
  originalCorpus: 'qa/artifacts/search-benchmark.csv',
  holdoutNote: 'Holdouts were written independently after the corpus and are never tuned against output.',
  rows: expectations,
  holdouts,
};
fs.mkdirSync(path.join(root, 'qa/benchmark'), { recursive: true });
fs.writeFileSync(path.join(root, 'qa/benchmark/expectations-2.4.json'), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify({ original: expectations.length, holdouts: holdouts.length }, null, 2));

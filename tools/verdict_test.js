// node tools/verdict_test.js: how verdict.js reads a link, held to the app's own list (Ledger/Data/RoastShare/VerdictSelfTest.swift).
const { read, timesLine } = require('../verdict.js');
let failed = 0, count = 0;
const ok = (name, pass, extra) => { count++; if (!pass) { failed++; console.log('FAIL  ' + name, extra === undefined ? '' : extra); } };
const good = 'v=1&i=k3x9qzt4mb&s=Starbucks';

ok('a bare question', read(good).store === 'Starbucks' && read(good).times === 1 && read(good).amount === null);
const full = read("v=1&i=k3x9qzt4mb&s=Dottie%27s%20Caf%C3%A9%20%26%20Grill%20%232&n=7&a=128450USD&w=aaaaaa1d0,bbbbbb4c");
ok('a full one', full.store === "Dottie's Café & Grill #2" && full.times === 7 && /1,284\.50/.test(full.amount) && full.dirty === 1 && full.clean === 1, full);
ok('28 letters of another script', read('v=1&i=k3x9qzt4mb&s=' + encodeURIComponent('日'.repeat(28))).store.length === 28);
ok('a line this page does not know is still a vote', read(good + '&w=aaaaaa1d77').dirty === 1);
for (const v of ['v=2&q=whatever%00', 'v=17']) ok('newer: ' + v, read(v) === 'newer');
ok('the count in words', timesLine(1) === null && timesLine(3) === 'Third time this week.' && timesLine(10) === 'Tenth time this week.' && timesLine(11) === '11 times this week.');

const voters = n => Array.from({ length: n }, (_, i) => 'aaaa' + 'abcdefghij'[Math.floor(i / 10)] + 'abcdefghij'[i % 10] + '1d').join(',');
const bad = ['', 'v=1', 'hello', 'v=&i=k3x9qzt4mb&s=A', 'v=0&i=k3x9qzt4mb&s=A', 'v=-1&i=k3x9qzt4mb&s=A', 'v=01&i=k3x9qzt4mb&s=A', 'v=1.5&i=k3x9qzt4mb&s=A',
  'v=1&i=K3X9QZT4MB&s=A', 'v=1&i=k3x9qzt4m&s=A', 'v=1&i=k3x9qzt4mbb&s=A', 'v=1&i=../../etc/&s=A', 'v=1&i=k3x9qzt4mb', 'v=1&i=k3x9qzt4mb&s=', 'v=1&i=k3x9qzt4mb&s=%20',
  'v=1&i=k3x9qzt4mb&s=%20Starbucks', 'v=1&i=k3x9qzt4mb&s=A%20%20B', 'v=1&i=k3x9qzt4mb&s=%3Cscript%3E', 'v=1&i=k3x9qzt4mb&s=A%0AB', 'v=1&i=k3x9qzt4mb&s=%E2%80%AEevil',
  'v=1&i=k3x9qzt4mb&s=%F0%9F%92%B8', 'v=1&i=k3x9qzt4mb&s=A%00B', 'v=1&i=k3x9qzt4mb&s=%24%7Bx%7D', 'v=1&i=k3x9qzt4mb&s=%25%40', 'v=1&i=k3x9qzt4mb&s=A%CC%81%CC%81%CC%81%CC%81',
  'v=1&i=k3x9qzt4mb&s=' + 'A'.repeat(29), 'v=1&i=k3x9qzt4mb&s=%', 'v=1&i=k3x9qzt4mb&s=%FF%FE', 'v=1&i=k3x9qzt4mb&s=...',
  good + '&n=1', good + '&n=0', good + '&n=100', good + '&n=-3', good + '&n=3x', good + '&n=%D9%A3', good + '&n=',
  good + '&a=14.20USD', good + '&a=1420', good + '&a=1420ZZZ', good + '&a=USD', good + '&a=0USD', good + '&a=-5USD', good + '&a=1420usd', good + '&a=99999999999USD',
  good + '&w=', good + '&w=aaaaaa', good + '&w=aaaaaa1x', good + '&w=aaaaaa0d', good + '&w=aaaaaad1', good + '&w=aaaaaa1d0,aaaaaa1c0', good + '&w=aaaaaa1d0,', good + '&w=AAAAAA1d0',
  good + '&w=aaaaaa1d100', good + '&w=aaaaaa1d01', good + '&w=aaaaaa1d<b>', good + '&w=' + voters(32), good + '&s=Again', good + '&z=1', good + '&', good + '&=', good + '&b=Chase',
  good + '&w=aaaaaa1d0&w=bbbbbb1c0', good + '&n=3&' + 'x'.repeat(1000), good + '&__proto__=1', good + '&constructor=1'];
for (const b of bad) ok('refused: ' + b.slice(0, 60), read(b) === 'broken', read(b));
ok('31 votes read', read(good + '&w=' + voters(31)).dirty === 31);
console.log(failed ? `${failed} FAILED of ${count}` : `ALL PASSED (${count} checks)`);
process.exit(failed ? 1 : 0);

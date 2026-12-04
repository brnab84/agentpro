import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseOfacCsv, parseUnXml } from '../src/modules/verification/sanctions.parse.js';

test('parseCsv: campos con comas y comillas dobladas dentro de comillas', () => {
  const rows = parseCsv('"1","AL-NASSER, Ahmad","individual"\n"2","Dijo ""hola""","entity"');
  assert.deepEqual(rows[0], ['1', 'AL-NASSER, Ahmad', 'individual']);
  assert.deepEqual(rows[1], ['2', 'Dijo "hola"', 'entity']);
});

test('parseOfacCsv: extrae id/nombre/tipo/programa y limpia -0-', () => {
  const csv = [
    '"36","AEROCARIBBEAN AIRLINES","-0- ","CUBA"',
    '"173","AL-NASSER, Ahmad","individual","SDGT"',
    '"999","-0-","individual","X"', // sin nombre → se descarta
  ].join('\n');
  const out = parseOfacCsv(csv);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { source: 'OFAC', entryId: '36', name: 'AEROCARIBBEAN AIRLINES', names: ['AEROCARIBBEAN AIRLINES'], type: '', program: 'CUBA' });
  assert.equal(out[1].name, 'AL-NASSER, Ahmad');
  assert.equal(out[1].type, 'individual');
});

test('parseUnXml: arma nombre, alias, nacionalidad, dob, programa', () => {
  const xml = `<CONSOLIDATED_LIST>
    <INDIVIDUALS>
      <INDIVIDUAL>
        <DATAID>6908555</DATAID>
        <FIRST_NAME>Mohammed</FIRST_NAME>
        <SECOND_NAME>Atef</SECOND_NAME>
        <UN_LIST_TYPE>Al-Qaida</UN_LIST_TYPE>
        <NATIONALITY><VALUE>EG</VALUE></NATIONALITY>
        <INDIVIDUAL_ALIAS><ALIAS_NAME>Abu Hafs</ALIAS_NAME></INDIVIDUAL_ALIAS>
        <INDIVIDUAL_DATE_OF_BIRTH><YEAR>1958</YEAR></INDIVIDUAL_DATE_OF_BIRTH>
      </INDIVIDUAL>
    </INDIVIDUALS>
  </CONSOLIDATED_LIST>`;
  const out = parseUnXml(xml);
  assert.equal(out.length, 1);
  const e = out[0];
  assert.equal(e.source, 'UN');
  assert.equal(e.entryId, '6908555');
  assert.equal(e.name, 'Mohammed Atef');
  assert.ok(e.names.includes('Abu Hafs'));
  assert.equal(e.nationality, 'EG');
  assert.equal(e.dob, '1958');
  assert.equal(e.program, 'Al-Qaida');
});

test('parseUnXml: XML vacío o sin individuos → []', () => {
  assert.deepEqual(parseUnXml('<CONSOLIDATED_LIST></CONSOLIDATED_LIST>'), []);
  assert.deepEqual(parseUnXml(''), []);
});

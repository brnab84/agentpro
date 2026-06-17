import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { listingIdFromUrl, mapBulkRow } from '../src/modules/properties/properties.service.js';

test('listingIdFromUrl extracts a stable listing id', () => {
  assert.equal(
    listingIdFromUrl('https://fincaraiz.elpais.com.co/aviso/fincas-alquiler-cali-vp2081566-brendadenavia'),
    'vp2081566',
  );
  assert.equal(listingIdFromUrl('https://www.zonaprop.com.ar/propiedades/casa-49876543.html'), '49876543');
  assert.equal(listingIdFromUrl('https://sitio.com/propiedad/casa-linda'), '');
});

test('mapBulkRow normalizes a CSV row', () => {
  const out = mapBulkRow({
    title: 'Depto 2 amb', price: '120.000', operation: 'venta', type: 'departamento',
    photos: 'http://a.jpg;http://b.jpg', beds: '2',
  });
  assert.equal(out.title, 'Depto 2 amb');
  assert.equal(out.price, 120000);
  assert.equal(out.operation, 'sale');
  assert.equal(out.type, 'apartment');
  assert.deepEqual(out.photos, ['http://a.jpg', 'http://b.jpg']);
  assert.equal(out.beds, 2);
});

test('mapBulkRow returns null without a title', () => {
  assert.equal(mapBulkRow({ price: '100' }), null);
});

test('mapBulkRow drops non-http photos', () => {
  const out = mapBulkRow({ title: 'X', photos: 'ftp://x;not-a-url;https://ok.jpg' });
  assert.deepEqual(out.photos, ['https://ok.jpg']);
});

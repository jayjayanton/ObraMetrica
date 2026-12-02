'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Product = require('../static/own-plans/product-link.js');

// Minimal synthetic fixture reproducing the observed storefront markup. The
// complete supplier page is deliberately not included in the repository.
const title = 'Piso flotante laminado Basic Sutter Oak con grosor de lámina de 6mm; Caja 2.92 m² - KRONOTEX';
const price = (amount, kind = 'sellingPrice') => {
  const [integer, fraction] = amount.split(',');
  return `<span class="vtex-product-price-1-x-${kind} vtex-product-price-1-x-${kind}--pdp">
    <span class="vtex-product-price-1-x-${kind}Value vtex-product-price-1-x-${kind}Value--pdp">
      <span class="vtex-product-price-1-x-currencyContainer vtex-product-price-1-x-currencyContainer--pdp">
        <span class="vtex-product-price-1-x-currencyCode vtex-product-price-1-x-currencyCode--pdp">$</span>
        <span class="vtex-product-price-1-x-currencyInteger vtex-product-price-1-x-currencyInteger--pdp">${integer}</span>
        <span class="vtex-product-price-1-x-currencyDecimal vtex-product-price-1-x-currencyDecimal--pdp">,</span>
        <span class="vtex-product-price-1-x-currencyFraction vtex-product-price-1-x-currencyFraction--pdp">${fraction}</span>
      </span>
    </span>
  </span>`;
};
const identity = (sku = '700262') => `<h1>${title}</h1>
  <div class="vtex-product-identifier-0-x-product-identifier--skuReferenceId"><span>SKU:</span><span>${sku}</span></div>`;
const recommendations = `<section class="vtex-product-summary-2-x-container">
  <h1>Otro piso laminado; Caja 1.50 m²</h1>
  <div class="vtex-product-identifier-0-x-product-identifier--skuReferenceId">SKU: 123456</div>
  ${price('12,99')}</section>`;
const installments = `<div class="vtex-product-price-1-x-installments--pdp">
  Difiérelo a 3 cuotas de: <span class="vtex-product-price-1-x-installmentValue--pdp">$15,15</span>
  </div>`;

test('exact PDP price spans populate current sale price and box facts without installment or recommendation prices', () => {
  const facts = Product.productFacts(`<main>${recommendations}${identity()}${price('45,45')}${installments}</main>`);
  assert.equal(facts.price, 45.45);
  assert.equal(facts.currency, 'USD');
  assert.equal(facts.selling_price_source, 'product_price_block');
  assert.equal(facts.source, 'copied_product_html');
  assert.equal(facts.sku, '700262');
  assert.equal(facts.name, title);
  assert.equal(facts.material, 'laminate');
  assert.equal(facts.finish, 'wood');
  assert.equal(facts.thickness_mm, 6);
  assert.equal(facts.coverage_m2, 2.92);
  assert.equal(facts.price_unit, 'box');
  assert.equal(facts.list_price, undefined);
});

test('a current price change is parsed from HTML and kept separate from the old list price', () => {
  const facts = Product.productFacts(identity('700263') + price('39,80') + price('45,45', 'listPrice') + installments);
  assert.equal(facts.price, 39.8);
  assert.equal(facts.list_price, 45.45);
  assert.equal(facts.sku, '700263');
});

test('installment and recommendation amounts alone cannot supply the product price', () => {
  const facts = Product.productFacts(identity() + installments + recommendations);
  assert.equal(facts.price, undefined);
  assert.equal(facts.sku, '700262');
  assert.equal(facts.coverage_m2, 2.92);
});

test('conflicting PDP prices and product identities remain unresolved', () => {
  assert.equal(Product.productFacts(identity() + price('45,45') + price('49,99')).price, undefined);
  assert.deepEqual(Product.productFacts(identity() + identity('700263') + price('45,45')), {});
  assert.deepEqual(Product.productFacts(price('45,45')), {});
});

test('a valid amount cannot mask an invalid additional current or previous-price candidate', () => {
  const invalidCurrent = '<span class="vtex-product-price-1-x-sellingPriceValue--pdp">$45.45 $50.00</span>';
  const current = Product.productFacts(identity() + price('45,45') + invalidCurrent);
  assert.equal(current.price, undefined);
  assert.equal(current.selling_price_source, undefined);
  const invalidPrevious = '<span class="vtex-product-price-1-x-listPriceValue--pdp">$49.99 $59.99</span>';
  const previous = Product.productFacts(identity() + price('45,45') + price('49,99', 'listPrice') + invalidPrevious);
  assert.equal(previous.price, 45.45);
  assert.equal(previous.list_price, undefined);
});

test('copied fragment parsing decodes entities and ignores scripts without executing them', () => {
  const html = identity().replace('m²', 'm&sup2;') + price('45,45') +
    `<script>globalThis.obraUnexpectedScriptExecution = true; '${identity('999999') + price('0,01')}'</script>`;
  assert.equal(Product.productFacts(html).price, 45.45);
  assert.equal(Product.productFacts(html).coverage_m2, 2.92);
  assert.equal(globalThis.obraUnexpectedScriptExecution, undefined);
  assert.throws(() => Product.productFacts('x'.repeat(20001)), /20.000/);
});

test('plain text copied from separate currency, integer, decimal and fraction spans retains the selling price', () => {
  const text = `${title}\nSKU:\n700262\n$\n45\n,\n45\nDifiérelo a 3 cuotas de:\n$\n15\n,\n15\nProductos relacionados\n$12,99`;
  const facts = Product.productFacts(text);
  assert.equal(facts.price, 45.45);
  assert.equal(facts.sku, '700262');
  assert.equal(facts.price_unit, 'box');
  assert.equal(facts.coverage_m2, 2.92);
});

test('plain-text fallback does not use amounts below financing or recommendation headings', () => {
  for (const otherPrice of ['Difiérelo a 3 cuotas de:\n$15,15', 'Productos relacionados\n$12,99', 'Recomendados\n$12,99']) {
    assert.equal(Product.productFacts(`${title}\nSKU: 700262\n${otherPrice}`).price, undefined);
  }
});

test('JSON product descriptions containing HTML still use the JSON parser', () => {
  const facts = Product.productFacts(JSON.stringify({
    '@type': 'Product', name: 'Synthetic flooring', sku: 'SYNTHETIC', description: '<div>Flooring</div>',
    offers: {'@type': 'Offer', price: 19.5, priceCurrency: 'USD', unitText: 'box'}
  }));
  assert.equal(facts.price, 19.5);
  assert.equal(facts.price_unit, 'box');
});

test('the Sutter Oak URL alone supplies no current price, SKU or coverage snapshot', () => {
  const facts = Product.fromProductUrl('https://www.kywi.com.ec/piso-laminado-de-madera-de-hdf-alta-resistencia-sutter-oak/p');
  assert.equal(facts.price, undefined);
  assert.equal(facts.coverage_m2, undefined);
  assert.equal(facts.price_unit, undefined);
  assert.equal(facts.sku, undefined);
});

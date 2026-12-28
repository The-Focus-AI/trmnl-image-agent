// Keep request details on the customer's device. Only the customer sends the email.
const form = document.querySelector('#catering');
const dishes = [...form.querySelectorAll('.pad input')];
const items = document.querySelector('#items');
const subtotal = document.querySelector('#subtotal');
const fallback = document.querySelector('#fallback');
const day = document.querySelector('#day');
const time = document.querySelector('#time');
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});

function checkPickup() {
  const parts = Object.fromEntries(eastern.formatToParts().map(({type, value}) => [type, value]));
  day.min = [parts.year, parts.month, parts.day].join('-');
  const now = parts.hour + ':' + parts.minute;
  time.setCustomValidity(day.value === day.min && time.value && time.value <= now
    ? 'Choose a future pickup time in Cornwall.' : '');
}

const choices = dishes.map(box => {
  const name = box.parentElement.textContent.trim();
  const price = Number(box.closest('section').querySelector('data').value);
  const row = document.createElement('li');
  const label = document.createElement('label');
  const quantity = document.createElement('input');
  const amount = document.createElement('span');
  Object.assign(quantity, { type: 'number', min: '1', required: true, value: '1' });
  quantity.setAttribute('aria-label', 'Quantity for ' + name);
  label.append(quantity, name);
  row.append(label, amount);
  items.append(row);
  return { box, name, price, row, quantity, amount };
});

function update() {
  fallback.hidden = true;
  fallback.querySelector('textarea').value = '';
  let total = 0;
  let count = 0;
  for (const { box, price, row, quantity, amount } of choices) {
    row.hidden = quantity.disabled = !box.checked;
    if (!box.checked) {
      quantity.value = '1';
      continue;
    }
    count++;
    const cost = price * quantity.valueAsNumber;
    amount.textContent = quantity.validity.valid ? '$' + cost : '—';
    total += quantity.validity.valid ? cost : NaN;
  }
  dishes[0].setCustomValidity(count ? '' : 'Choose at least one dish.');
  document.querySelector('#hint').textContent = count
    ? 'Check quantities and choose a pickup time.'
    : 'Select dishes, then enter your pickup details.';
  subtotal.value = Number.isFinite(total) ? '$' + total : '—';
  checkPickup();
}

form.addEventListener('input', update);
window.addEventListener('pageshow', update);
form.addEventListener('submit', event => {
  event.preventDefault();
  checkPickup();
  if (!form.reportValidity()) return;

  const lines = choices.filter(({box}) => box.checked)
    .map(({name, quantity, amount}) => quantity.value + ' × ' + name + ' (' + amount.textContent + ')');
  const message = [
    'Hello Cornwall Market,', '', 'Could you confirm this catering request?', ...lines,
    'Subtotal: ' + subtotal.value, '',
    'Name: ' + document.querySelector('#customer').value.trim(),
    'Phone: ' + document.querySelector('#phone').value.trim(),
    'Requested pickup: ' + day.value + ' at ' + time.value + ' ET',
  ].join('\r\n');
  fallback.querySelector('textarea').value = message;
  fallback.hidden = false;
  const address = document.querySelector('.contact a[href^="mailto:"]').href.split('?')[0];
  window.location.href = address + '?subject=Catering%20request&body=' + encodeURIComponent(message);
});
update();
document.querySelector('#request').hidden = false;

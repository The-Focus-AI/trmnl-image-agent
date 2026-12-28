const note = document.querySelector('#note');
note.addEventListener('submit', event => {
  event.preventDefault();
  const [name, email, message] = note.elements;
  const body = message.value.trim() + '\r\n\r\n' + name.value.trim() + '\r\n' + email.value;
  window.location.href = 'mailto:info@cornwallmarket.com?subject=Market%20inquiry&body=' + encodeURIComponent(body);
});
note.hidden = false;

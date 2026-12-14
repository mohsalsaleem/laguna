export const title = 'Workshop registration';

const initial = { screen: 'workshop', name: '', email: '', attendance: '' };
const titles = {
  workshop: 'Design workshop',
  tickets: 'Choose a ticket',
  registration: 'Your details',
  review: 'Review registration',
  confirmation: 'Registration complete',
};

const screens = {
  workshop: `
    <p class="workshop-kicker">Saturday, 10:00 AM</p>
    <h2>Design workshop</h2>
    <p>Spend two hours sketching and testing a product idea with a small group.</p>
    <button type="button" class="primary" data-map-control="choose-ticket">Choose a ticket</button>`,
  tickets: `
    <h2>Choose a ticket</h2>
    <p>Pick how you’ll attend the workshop.</p>
    <button type="button" class="primary" data-map-control="in-person">Attend in person</button>
    <button type="button" data-map-control="online">Join online</button>`,
  registration: `
    <h2>Your details</h2>
    <p data-attendance></p>
    <form>
      <label>Full name<input type="text" required data-map-control="name" name="name"></label>
      <label>Email<input type="email" required data-map-control="email" name="email"></label>
      <button type="submit" class="primary" data-map-control="review">Review registration</button>
    </form>`,
  review: `
    <h2>Review registration</h2>
    <dl><dt>Full name</dt><dd data-value="name"></dd><dt>Email</dt><dd data-value="email"></dd>
      <dt>Ticket</dt><dd data-attendance></dd></dl>
    <button type="button" class="primary" data-map-control="confirm">Confirm registration</button>`,
  confirmation: `
    <h2>Registration complete</h2>
    <p data-confirmation></p>`,
};

function renderScreen(root, state) {
  root.innerHTML = '<article class="workshop">' + screens[state.screen] + '</article>';
  for (const input of root.querySelectorAll('input')) input.value = state[input.name];
  for (const value of root.querySelectorAll('[data-value]')) value.textContent = state[value.dataset.value];
  for (const ticket of root.querySelectorAll('[data-attendance]')) ticket.textContent = state.attendance + ' ticket';
  const confirmation = root.querySelector('[data-confirmation]');
  if (confirmation) confirmation.textContent = state.name + ', your ' + state.attendance.toLowerCase() + ' ticket is reserved.';
}

export function mount(root, { changed }) {
  let state = { ...initial };
  const destinations = {
    'choose-ticket': { screen: 'tickets' },
    'in-person': { screen: 'registration', attendance: 'In person' },
    online: { screen: 'registration', attendance: 'Online' },
    confirm: { screen: 'confirmation' },
  };

  function render() {
    renderScreen(root, state);
  }

  function go(update, label, action) {
    state = { ...state, ...update };
    render();
    changed({ label, action });
  }

  root.addEventListener('click', event => {
    const element = event.target.closest('button[data-map-control]');
    if (!element) return;
    const destination = destinations[element.dataset.mapControl];
    if (destination) go(destination, element.textContent.trim(), element.dataset.mapControl);
  });

  root.addEventListener('input', event => {
    const { name, value } = event.target;
    if (name !== 'name' && name !== 'email') return;
    state = { ...state, [name]: value };
    changed({ label: 'Edit ' + (name === 'name' ? 'full name' : 'email'), action: name, checkpoint: false });
  });

  root.addEventListener('submit', event => {
    event.preventDefault();
    go({ screen: 'review' }, 'Review registration', 'review');
  });

  render();
  return {
    snapshot: () => ({ ...state }),
    restore(snapshot) {
      state = { ...snapshot };
      render();
    },
    describe: () => ({
      title: titles[state.screen],
      values: {
        ...(state.attendance ? { attendance: state.attendance } : {}),
        ...(['registration', 'review', 'confirmation'].includes(state.screen)
          ? { name: state.name, email: state.email } : {}),
      },
    }),
  };
}

export async function runExample(invoke, initialCheckpoint) {
  async function verify(field, value) {
    const result = await invoke('expect', { field, value });
    if (!result.passed) throw new Error('Check failed: ' + field);
  }

  await invoke('restore', { checkpoint: initialCheckpoint });
  await invoke('act', { control: 'choose-ticket' });
  await invoke('act', { control: 'in-person' });
  await invoke('act', { control: 'name', action: 'fill', value: 'Alex Rivera' });
  const form = await invoke('act', { control: 'email', action: 'fill', value: 'alex@example.com' });
  await invoke('act', { control: 'review' });
  await verify('title', 'Review registration');
  await verify('value.attendance', 'In person');
  await verify('value.name', 'Alex Rivera');
  await verify('value.email', 'alex@example.com');
  await invoke('restore', { checkpoint: form.checkpoint });
  await verify('title', 'Your details');
  await verify('value.name', 'Alex Rivera');
  await verify('value.email', 'alex@example.com');
  return 'All agent checks passed. Your form is restored and ready to edit.';
}

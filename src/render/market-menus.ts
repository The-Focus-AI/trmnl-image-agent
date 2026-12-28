import { escapeHtml } from './svg.js';

export const orderUrl = 'https://cornwallmarket.toast.site/order/the-cornwall-market-25-kent-road-south';

// A menu line is a dish name followed by an optional " | description".
// The same five lists feed the full menu, individual menus and saved bookmarks.
export const defaultMenu = {
  pastries: [
    'Pain au chocolat',
    'Croissant',
    'French onion croissant',
    'Almond croissant',
    'Assorted muffins',
    'Assorted cookies',
    'Flourless miniature cake',
    'Apple Danish',
    'Ham & cheese croissant',
  ],
  breads: ['French baguette', 'Sourdough'],
  breakfast: [
    'Egg & Cheese | Over-medium farm eggs and American cheese on a Market roll',
    'Breakfast Burrito | Scrambled farm eggs, bacon, cheddar cheese and smashed avocado on a flour tortilla',
    'Steak & Eggs Wrap | Grass-fed shaved ribeye steak, scrambled farm eggs and sautéed onion on a flour tortilla',
    'Biscuits & Gravy | Two country-style biscuits topped with homemade breakfast sausage gravy',
    'Fresh Bagels | Made daily',
  ],
  lunch: [
    'Smash Burger | 4 oz. beef patty, American cheese, shaved onion, pickles and burger sauce on a Market bun',
    'Fried Chicken Sandwich | Buttermilk-brined chicken breast, lettuce, tomato and homemade ranch dressing on a Market bun',
    'Spicy Fried Chicken Sandwich | Buttermilk-brined chicken breast tossed in custom hot sauce with pickles and ranch on a Market bun',
    'Falafel Sandwich | Fresh-made falafel, vegan tzatziki, pickles, pickled onion and tahini in pita',
    'Chicken Tenders | Fried buttermilk-brined chicken breast strips',
  ],
  salads: ['Seasonal Grains & Mixed Greens Bowl', 'Greens, Beets & Goat Cheese Salad'],
};

const pages = [
  { title: 'Market menus', paths: ['/menus'], columns: [['breakfast', 'salads'], ['lunch'], ['pastries', 'breads']] },
  { title: 'Breakfast & lunch', paths: ['/lunch', '/breakfast'], columns: [['breakfast', 'salads'], ['lunch']] },
  { title: 'Pastries & bread', paths: ['/pastries', '/pastries-1', '/menus-1'], columns: [['pastries'], ['breads']] },
] satisfies { title: string; paths: string[]; columns: (keyof typeof defaultMenu)[][] }[];

function dish(line: string) {
  const [name, ...details] = line.split(' | ');
  const description = details.join(' | ').trim();
  return `<li><strong>${escapeHtml(name.trim())}</strong>${description ? `<p>${escapeHtml(description)}</p>` : ''}</li>`;
}

function group(title: string, lines: string[], note = '') {
  if (!lines.length) return '';
  return `<section><h2>${title}</h2>${note ? `<p class="menu-note">${note}</p>` : ''}
    <ul>${lines.map(dish).join('')}</ul></section>`;
}

export function menuPage(path: string, menu = defaultMenu) {
  const route = path.replace(/\/$/, '');
  const current = pages.find(page => page.paths.includes(route));
  if (!current) return null;

  const links = pages.map(page =>
    `<a href="${page.paths[0]}"${page === current ? ' aria-current="page"' : ''}>${escapeHtml(page.title)}</a>`);
  const sections = {
    breakfast: group('Breakfast', menu.breakfast, 'Served all day'),
    lunch: group('Lunch', menu.lunch),
    salads: group('Salads', menu.salads),
    pastries: group('Pastries', menu.pastries, 'Our typical selection, baked fresh daily. First come, first served.'),
    breads: group('Breads', menu.breads),
  };
  const columns = current.columns.map(keys => keys.map(key => sections[key]).join('')).filter(Boolean);

  return {
    title: current.title,
    body: `<div class="food-menu">
      <div class="menu-heading">
        <h1>${escapeHtml(current.title)}</h1>
        <a href="${orderUrl}">See prices and order ahead <span aria-hidden="true">↗</span></a>
      </div>
      <nav aria-label="Food menus">${links.join('')}<a href="/catering">Catering</a></nav>
      <div class="menu-columns">${columns.map(column => `<div>${column}</div>`).join('') || '<p>Please check with the Market for today’s selection.</p>'}</div>
    </div>`,
  };
}

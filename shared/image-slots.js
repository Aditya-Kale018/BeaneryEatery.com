/**
 * What each image slot actually is, and where it appears on the site.
 *
 * The slot ids in the code ("feat-coffee", "pair-guji") mean nothing on their
 * own, so the admin needs this to show a person which photograph they are about
 * to replace. `note` is the original art direction for the shot - useful when
 * briefing a replacement.
 */

export const SLOT_GROUPS = [
  {
    page: 'Sitewide',
    sections: [
      {
        name: 'Beanery face relief',
        slots: [['face-relief', 'Beanery face relief', 'The plaster face artwork used in the opening sequence, coffee feature and home story section']],
      },
    ],
  },
  {
    page: 'Home',
    sections: [
      {
        name: 'Hero',
        slots: [
          ['hero-grid-1', 'Hero — large left', 'The dining room in warm daylight: banquette, glassware, marble counter, guests mid-meal'],
          ['hero-grid-2', 'Hero — middle', 'Espresso extraction into a warm cup, crema forming, barista hands'],
          ['hero-grid-3', 'Hero — right', "Chef's hands finishing a dish with sauce and oil, overhead, dark ceramic"],
        ],
      },
      {
        name: 'Four Beanery signatures',
        slots: [
          ['bakery-1', 'Bake House', 'Levain loaves cooling on racks, scored crust, flour and morning light'],
          ['dishstory-1', 'European Food', 'A European-style café dish from the Beanery kitchen'],
          ['good-ambience', 'Good Ambience & Facilities', 'The welcoming Beanery dining room'],
        ],
      },
      {
        name: 'Coffee feature',
        slots: [['feat-coffee', 'Coffee feature', 'V60 pour in a spiral, gooseneck kettle, steam catching daylight (portrait)']],
      },
      {
        name: 'Featured dishes',
        slots: [
          ['frittata-omelette', 'Frittata Omelette', 'Italian-style frittata with vegetables, served with baked beans and sourdough'],
          ['neapolitan-pizza', 'Neapolitan Pizza', 'Buffalo chicken pizza with onions, mozzarella and ranch'],
          ['grilled-pomfret-capers', 'Grilled Pomfret', 'Grilled pomfret with lemon caper sauce and vegetables'],
        ],
      },
      {
        name: 'Signature dishes rail',
        slots: [
          ['chicken-croquettes-muhammara', 'Chicken Croquettes', 'Golden chicken croquettes served with smoky muhammara sauce'],
          ['mango-ube', 'Mango Ube', 'Mango ube drink with creamy milk, served over ice'],
          ['gnocchi-pumpkin-sauce', 'Gnocchi with Pumpkin Sauce', 'Gnocchi in creamy pumpkin sauce with parmesan and sweet potato crisps'],
          ['hot-matcha-latte', 'Iced Matcha', 'Iced matcha with creamy milk'],
          ['truffle-mushroom-sandwich', 'Truffle Mushroom Sandwich', 'Toasted focaccia with roasted mushrooms and truffle cheese filling'],
          ['roast-tomato-ricotta', 'Roast Tomato Ricotta', 'Roast tomatoes with olive oil, herbs and whipped ricotta'],
          ['chocolate-orange-cake', 'Chocolate Orange Cake', 'Chocolate orange cake topped with a glazed orange slice'],
          ['eggplant-cream-cheese-roll', 'Eggplant Cream Cheese Roll', 'Eggplant rolls filled with creamy cheese over pomodoro sauce'],
        ],
      },
      {
        name: 'All day (daypart rail)',
        slots: [
          ['part-morning', 'Morning', 'Sunlight across the counter, espresso being pulled, croissants on a tray'],
          ['part-afternoon', 'Afternoon', 'Two guests at a window table mid-conversation, plated pasta, west light'],
          ['part-evening', 'Evening', 'Low warm light, shared plates and glassware on marble, candle'],
        ],
      },
      {
        name: 'Pairings',
        slots: [
          ['pair-guji', 'Pairing — Banoffee Iced Latte', 'Banoffee Iced Latte with Aglio Olio'],
          ['pair-cortado', 'Pairing — Dirty Hot Chocolate', 'Dirty Hot Chocolate with Nutella Pancakes'],
          ['pair-lychee', 'Pairing — Coconut Cloud Matcha', 'Coconut Cloud Matcha with Gnocchi with Pumpkin Sauce'],
          ['pair-kenya', 'Pairing — Mango Ube', 'Mango Ube with Neapolitan Veg Pizza'],
          ['pair-espresso', 'Pairing — Citrus Cold Brew', 'Citrus Cold Brew with Chicken Xacuti and Butter Garlic Rice'],
        ],
      },
    ],
  },

  {
    page: 'Coffee',
    sections: [
      {
        name: 'Hero',
        slots: [['coffee-hero', 'Coffee hero', 'Cupping table mid-session: bowls, spoons, green and roasted lots, hands']],
      },
      {
        name: 'Origins',
        slots: [
          ['bean-eth', 'Carbonic Naturals', 'Carbonic naturals coffee beans from Tamil Nadu, warm studio light'],
          ['bean-col', 'Pineapple Fermented', 'Pineapple fermented coffee beans, golden hour studio, linen surface'],
          ['bean-ken', 'Ratnagiri Culture Process', 'Ratnagiri culture coffee beans from Maharashtra, warm natural light'],
          ['bean-ind', 'Attikan Estate Arabica', 'Attikan estate arabica beans from Karnataka, cupping setup'],
        ],
      },
      {
        name: 'Brew methods',
        slots: [
          ['brew-origami', 'Origami Dripper', 'Origami dripper pouring into carafe, studio light'],
          ['brew-clever', 'Clever Dripper', 'Clever dripper releasing brew into carafe'],
          ['brew-v60', 'V60 Pour Over', 'Gooseneck kettle pouring in a spiral, steam catching daylight'],
          ['brew-french-press', 'French Press', 'French press on a linen tray, two cups, morning table'],
          ['brew-chemex', 'Chemex', 'Chemex glass flask with wood collar, filtered brew'],
          ['brew-kalita', 'Kalita Wave', 'Kalita wave dripper, stainless steel, brew dripping into server'],
          ['brew-aeropress', 'AeroPress', 'AeroPress mid-plunge, barista hands, close crop'],
          ['brew-cb', 'Cold Brew', 'Tall glass of cold brew, clear ice, condensation, dark wood'],
        ],
      },
      {
        name: 'Seasonal drink',
        slots: [['bev-hero', 'Seasonal drink', 'Saffron latte in glass on marble, cardamom and linen props']],
      },
    ],
  },

  {
    page: 'Our story',
    sections: [
      {
        name: 'Hero',
        slots: [['story-hero', 'Story hero', 'The room in afternoon light: occupied tables, glassware, west sun across marble']],
      },
      {
        name: 'The founder',
        slots: [['founder-kamlesh', 'Kamlesh Kale', 'Portrait of founder Kamlesh Kale']],
      },
    ],
  },

  {
    page: 'Experiences',
    sections: [
      {
        name: 'Spaces & gatherings',
        slots: [
          ['open-lounge', 'The Open Lounge', 'The Open Lounge at Beanery, with rattan chairs and warm pendant lights'],
          ['rooftop-table', 'The Rooftop Table', 'Beanery rooftop prepared for an evening'],
          ['exp-2', 'The Meeting Room', 'A conference room prepared for a team meeting'],
          ['sunday-brunch', 'Sunday Brunch', 'A spread of freshly baked breads for Sunday brunch at Beanery'],
        ],
      },
    ],
  },
];

/** Flat lookup: slot id -> { page, section, label, note, unused }. */
export const SLOT_INFO = Object.fromEntries(
  SLOT_GROUPS.flatMap((group) =>
    group.sections.flatMap((section) =>
      section.slots.map(([id, label, note]) => [
        id,
        { id, page: group.page, section: section.name, label, note, unused: Boolean(group.unused) },
      ]),
    ),
  ),
);

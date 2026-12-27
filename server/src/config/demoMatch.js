'use strict';
// The seed data for the always-on demo match. All names are fictional.
const demo = {
  matchId: 'demo',
  title: 'Krik Kings vs Buzz Blasters (Demo)',
  teams: [
    {
      name: 'Krik Kings',
      shortName: 'KRK',
      players: [
        'Aarav Nair', 'Vihaan Rao', 'Kabir Sethi', 'Ishaan Mehra', 'Reyansh Gill', 'Arjun Pillai',
        'Dhruv Bansal', 'Yash Kapoor', 'Rohan Das', 'Siddharth Iyer', 'Neel Joshi',
      ],
    },
    {
      name: 'Buzz Blasters',
      shortName: 'BZB',
      players: [
        'Dev Malhotra', 'Aditya Rane', 'Karan Thapar', 'Mihir Desai', 'Tanish Bhatt', 'Veer Chopra',
        'Ansh Kulkarni', 'Pranav Menon', 'Harsh Vora', 'Laksh Sinha', 'Om Bedi',
      ],
    },
  ],
};

const FIRST = ['Aarav', 'Vihaan', 'Kabir', 'Ishaan', 'Reyansh', 'Arjun', 'Dhruv', 'Yash', 'Rohan', 'Neel', 'Dev'];
const squad = (last) => FIRST.map((first) => `${first} ${last}`);

// 4 groups: ek khelta hai, baaki 3 line mein. Khatam hone wala group sabse peeche.
demo.fixtures = [
  demo.teams,
  [
    { name: 'Pixel Panthers', shortName: 'PXP', players: squad('Sharma') },
    { name: 'Cloud Chargers', shortName: 'CLC', players: squad('Verma') },
  ],
  [
    { name: 'Solar Strikers', shortName: 'SLS', players: squad('Patel') },
    { name: 'River Royals', shortName: 'RVR', players: squad('Reddy') },
  ],
  [
    { name: 'Metro Mavericks', shortName: 'MTM', players: squad('Singh') },
    { name: 'Hill Hawks', shortName: 'HLH', players: squad('Gupta') },
  ],
];

module.exports = demo;
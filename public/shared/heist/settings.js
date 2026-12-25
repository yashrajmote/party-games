// Every number you may want to change in Laser Heist. The TV, the phones and the tests all use these.
// The phone check screen (press M on the Mac) can change the first group while people move around.
export const SETTINGS = {
  // How a phone judges movement
  still: 0.3, // m/s². Calmer than this counts as standing still.
  jolt: 4, // m/s². Harder than this sets off the alarm.
  tilt: 25, // degrees away from flat
  grace: 0.7, // seconds to stop after the light turns red

  // Alarms
  alarms: 3, // shared by the crew, fresh for every scene
  together: 1, // seconds: jolts this close together cost only one alarm
  footage: 5, // seconds of security footage
  mugshots: 7.5, // seconds of mugshots after the last alarm
  steady: 3, // seconds to get ready again

  // Scenes. "creep" is how many seconds of gentle movement it takes to cross.
  call: { intro: 1, wait: 45 }, // once someone is ready, wait this long for the others
  gallery: { intro: 7, creep: 20 },
  hall: { intro: 7, creep: 35, green: [3, 7], red: [2, 4], warn: 1 },
  vault: { intro: 7, lift: 6 },
  escape: { intro: 6.5, creep: 35, clock: 60 },
  lighthouse: { intro: 8, hold: 5 },
  clear: 3.5, // seconds to enjoy finishing a scene
};

// The ones with a slider on the phone check screen: name, label, lowest, highest, step, unit.
export const SLIDERS = [
  ['still', 'Still is under', 0.1, 0.8, 0.02, 'm/s²'],
  ['jolt', 'A jolt is over', 2, 9, 0.25, 'm/s²'],
  ['tilt', 'Too tilted is over', 10, 45, 1, '°'],
  ['grace', 'Time to stop on red', 0.3, 1.5, 0.05, 's'],
];

export const SCENES = ['call', 'gallery', 'hall', 'vault', 'escape', 'lighthouse'];

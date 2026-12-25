// Everything Vesper says. Each line has a name, the words, and who hears it:
//   'one'  one phone at a time, a different one each time
//   'all'  every phone at once
// To use a real voice, record a line and save it as voice/recorded/NAME.m4a, for example voice/recorded/freeze.m4a.
export const LINES = {
  'call-hello': { text: "You're late. Never mind. I have a job for you.", to: 'one' },
  'call-story': { text: 'A collector stole the diamond that lit our lighthouse. The village has been dark ever since.', to: 'one' },
  'call-flat': { text: 'Hold the phone flat, like a tray of very full glasses.', to: 'one' },
  'gallery-in': { text: "You're inside. Slowly now. The floor is listening.", to: 'one' },
  'gallery-on': { text: 'Lovely. Like a cat with a guilty conscience.', to: 'one' },
  'gallery-out': { text: 'Not bad. That was the easy room.', to: 'one' },
  'hall-in': { text: 'There is a guard in here. When the room turns red, you are furniture.', to: 'one' },
  freeze: { text: 'Freeze.', to: 'all' },
  go: { text: 'Go.', to: 'one' },
  'hall-close': { text: 'Nearly there. Do not get excited.', to: 'one' },
  'hall-out': { text: 'He looked right at you, and saw a lamp. Beautiful.', to: 'one' },
  'vault-in': { text: 'There she is. Everyone, raise your phones. Slowly, and together.', to: 'one' },
  'vault-wait': { text: "Someone has stopped. She won't rise without all of you.", to: 'one' },
  'vault-out': { text: "She's ours. Now, why is it so quiet?", to: 'one' },
  'escape-in': { text: "They've cut the lights. Left door. Now.", to: 'all' },
  'escape-carrier': { text: 'You have the diamond. Keep it level. No pressure.', to: 'carrier' },
  'escape-half': { text: 'Thirty seconds. Quick feet, quiet hands.', to: 'one' },
  'escape-late': { text: 'Ten seconds!', to: 'one' },
  'escape-out': { text: 'Fresh air. I knew you could do it. Mostly.', to: 'one' },
  'light-in': { text: 'Set her down gently. Now hold still, one last time.', to: 'one' },
  'light-out': { text: "Look at that. They're home. Goodnight, thieves.", to: 'all' },
  'alarm-one': { text: "That was the alarm. Let's all pretend it was the wind.", to: 'one' },
  'alarm-two': { text: 'One more like that and you will need a lawyer.', to: 'one' },
  caught: { text: 'Smile for the camera, darlings.', to: 'one' },
  'too-slow': { text: 'Out of time. They locked the doors.', to: 'one' },
  again: { text: "I've bribed someone. Same room, from the top.", to: 'one' },
};

// Lists that the server, the TV and the phones all share.
export const MAX_PLAYERS = 16;

export const PLAYER_COLORS = [
  '#ff4d5e', '#2f9bff', '#ffc21f', '#2fc56d', '#a45cff', '#ff8a2a',
  '#19c8c8', '#ff6fb8', '#8bd42f', '#5b6cff', '#d98a4b', '#f25fe0',
  '#4fb3a1', '#c9b037', '#7f8ea3', '#e8e8f0',
];

export const HAIR_STYLES = [
  { id: 'short', label: 'Short' },
  { id: 'buzz', label: 'Buzz' },
  { id: 'messy', label: 'Swept' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'curly', label: 'Curly' },
  { id: 'shag', label: 'Long curls' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bun', label: 'Bun' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'cap', label: 'Cap' },
  { id: 'bald', label: 'Bald' },
];

export const HAIR_COLORS = [
  { id: 'black', hex: '#1d1a1f' },
  { id: 'darkbrown', hex: '#3d2519' },
  { id: 'brown', hex: '#6f4326' },
  { id: 'auburn', hex: '#96401f' },
  { id: 'ginger', hex: '#d9692a' },
  { id: 'blonde', hex: '#e9bd62' },
  { id: 'grey', hex: '#b4b7bf' },
  { id: 'pink', hex: '#ff6fae' },
  { id: 'blue', hex: '#3d8bff' },
  { id: 'green', hex: '#3fc46b' },
];

// The faces a player can have. "normal" is required, the rest are bonus photos.
export const EXPRESSIONS = ['normal', 'shocked', 'angry', 'laughing'];

export const EMOTES = [
  { id: 'shocked', icon: '😱', label: 'Shocked' },
  { id: 'laughing', icon: '😂', label: 'Laughing' },
  { id: 'angry', icon: '😡', label: 'Angry' },
  { id: 'dizzy', icon: '😵‍💫', label: 'Dizzy' },
  { id: 'hurt', icon: '🤕', label: 'Hurt' },
  { id: 'crying', icon: '😭', label: 'Crying' },
];

export const BUTTONS = ['spin', 'dash'];

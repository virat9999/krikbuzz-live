// Stable deterministic fictional display names mapped strictly at presentation layer.
// Does NOT modify immutable player indices, backend payloads, or historical attribution.
const BATTER_NAMES = [
  "Aarav Nair",
  "Rohan Kulkarni",
  "Vikram Deshmukh",
  "Karthik Reddy",
  "Nikhil Rao",
  "Siddharth Menon",
  "Pranav Joshi",
  "Devansh Mehta",
  "Arjun Verma",
  "Kunal Sharma",
  "Harsh Patel",
] as const;

const BOWLER_NAMES = [
  "Sameer Khan",
  "Ishaan Iyer",
  "Tanmay Bose",
  "Varun Pillai",
  "Raghav Kapoor",
] as const;

export function batterDisplayName(index: number): string {
  return BATTER_NAMES[index] ?? `Batter ${index + 1}`;
}

export function bowlerDisplayName(index: number): string {
  return BOWLER_NAMES[index] ?? `Bowler ${index + 1}`;
}

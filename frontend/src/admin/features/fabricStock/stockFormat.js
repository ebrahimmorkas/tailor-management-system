import { formatNumber } from '../../../utils/number';

// Shared wording for fabric stock (Fabric Stock + Fabric Master).

export const meters = (value) => `${formatNumber(value ?? 0)} m`;

export const rollsText = (count) => `${formatNumber(count ?? 0, 0)} ${count === 1 ? 'roll' : 'rolls'}`;

// "4 rolls (3 full, 1 open)" / "4 full rolls".
export const rollMix = ({ rolls, fullRolls, openRolls }) => {
  if (!openRolls) return `${formatNumber(fullRolls, 0)} full ${fullRolls === 1 ? 'roll' : 'rolls'}`;
  if (!fullRolls) return `${formatNumber(openRolls, 0)} open ${openRolls === 1 ? 'roll' : 'rolls'}`;
  return `${rollsText(rolls)} (${formatNumber(fullRolls, 0)} full, ${formatNumber(openRolls, 0)} open)`;
};

export const ENTRY_TYPES = {
  opening: { label: 'Opening stock', tone: 'blue' },
  increase: { label: 'Increase', tone: 'green' },
  decrease: { label: 'Decrease', tone: 'red' },
  adjustment: { label: 'Adjustment', tone: 'amber' },
};

// "+90 m" / "-3.5 m" / "0 m".
export const signedMeters = (value) => {
  if (!value) return '0 m';
  return `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))} m`;
};

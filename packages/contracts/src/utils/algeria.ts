const units = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize'
];

const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

const belowHundred = (value: number): string => {
  if (value < 17) return units[value];
  if (value < 20) return `dix-${units[value - 10]}`;
  if (value < 70) {
    const ten = Math.floor(value / 10);
    const unit = value % 10;
    return unit === 0 ? tens[ten] : `${tens[ten]}${unit === 1 ? ' et un' : `-${units[unit]}`}`;
  }
  if (value < 80) {
    const remainder = value - 60;
    return remainder === 11 ? 'soixante et onze' : `soixante-${belowHundred(remainder)}`;
  }

  const remainder = value - 80;
  if (remainder === 0) return 'quatre-vingts';
  return `quatre-vingt-${belowHundred(remainder)}`;
};

const belowThousand = (value: number): string => {
  if (value < 100) return belowHundred(value);

  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const prefix = hundreds === 1 ? 'cent' : `${units[hundreds]} cent${remainder === 0 ? 's' : ''}`;

  return remainder === 0 ? prefix : `${prefix} ${belowHundred(remainder)}`;
};

const integerInFrench = (value: number): string => {
  if (value === 0) return units[0];

  const scales = ['', 'mille', 'million', 'milliard', 'billion', 'billiard'];
  const groups: number[] = [];
  let remaining = value;

  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  if (groups.length > scales.length) {
    throw new RangeError('Amount is too large to convert to French words.');
  }

  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index--) {
    const group = groups[index];
    if (group === 0) continue;

    if (index === 1) {
      parts.push(group === 1 ? 'mille' : `${belowThousand(group)} mille`);
    } else if (index > 1) {
      const scale = scales[index];
      parts.push(`${belowThousand(group)} ${scale}${group > 1 ? 's' : ''}`);
    } else {
      parts.push(belowThousand(group));
    }
  }

  return parts.join(' ');
};

export const calculateAlgerianFiscalStamp = (amountDzd: number): number => {
  if (!Number.isFinite(amountDzd) || amountDzd <= 300) return 0;

  const taxableBase = Math.ceil(amountDzd / 100) * 100;
  const rate = taxableBase <= 30_000 ? 1 : taxableBase <= 100_000 ? 1.5 : 2;
  return Math.max(Math.round(taxableBase * rate) / 100, 5);
};

export const amountInAlgerianFrenchWords = (amountDzd: number): string => {
  if (!Number.isFinite(amountDzd)) {
    throw new RangeError('Amount must be a finite number.');
  }

  const negative = amountDzd < 0;
  const absolute = Math.abs(amountDzd);
  let whole = Math.floor(absolute);
  let centimes = Math.round((absolute - whole) * 100);
  if (centimes === 100) {
    whole++;
    centimes = 0;
  }

  const dinars = integerInFrench(whole);
  if (whole === 0 && centimes === 0) return 'Zéro dinar algérien';

  const amount = `${negative ? 'moins ' : ''}${dinars} ${whole === 1 ? 'dinar algérien' : 'dinars algériens'}`;
  const withCentimes =
    centimes === 0 ? amount : `${amount} et ${belowHundred(centimes)} ${centimes === 1 ? 'centime' : 'centimes'}`;

  return `${withCentimes.charAt(0).toUpperCase()}${withCentimes.slice(1)}`;
};

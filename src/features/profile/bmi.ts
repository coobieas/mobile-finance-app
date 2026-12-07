import { round1 } from '@/lib/chart-scale';
import { ageOn, type LocalDate } from '@/lib/local-date';

/**
 * WHO's adult BMI classification (WHO Europe fact sheet "Nutrition: maintaining a healthy
 * lifestyle"): below 18.5 underweight, 18.5–24.9 normal, 25.0–29.9 pre-obesity, 30.0–34.9,
 * 35.0–39.9 and 40 or more obesity classes I–III. It is for adults over 20; younger people are
 * judged by BMI-for-age charts, so the profile shows nothing for them.
 */
export const BMI_MIN_AGE = 20;

export const bmiClasses = [
  'underweight',
  'normal',
  'preobesity',
  'obesity1',
  'obesity2',
  'obesity3',
] as const;
export type BmiClass = (typeof bmiClasses)[number];

/** Upper bounds (exclusive) of each class but the last, on BMI rounded to one decimal. */
const UPPER: Record<Exclude<BmiClass, 'obesity3'>, number> = {
  underweight: 18.5,
  normal: 25,
  preobesity: 30,
  obesity1: 35,
  obesity2: 40,
};

export interface Bmi {
  /** kg/m², rounded to one decimal as the WHO table is. */
  value: number;
  class: BmiClass;
}

/** Weight in kg divided by the square of height in metres, with its WHO class. */
export function bmiFor(weightKg: number, heightCm: number): Bmi | null {
  if (!(weightKg > 0) || !(heightCm > 0)) return null;
  const value = round1(weightKg / (heightCm / 100) ** 2);
  const found = bmiClasses.find((c) => c === 'obesity3' || value < UPPER[c]);
  return { value, class: found ?? 'obesity3' };
}

/** The BMI to show in the profile: none below BMI_MIN_AGE or without a weighing. */
export function profileBmi(
  profile: { birthDate: LocalDate; heightCm: number },
  weightKg: number | null,
  today: LocalDate,
): Bmi | null {
  if (weightKg == null || ageOn(profile.birthDate, today) < BMI_MIN_AGE) return null;
  return bmiFor(weightKg, profile.heightCm);
}

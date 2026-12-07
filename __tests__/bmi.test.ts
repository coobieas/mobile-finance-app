/**
 * @jest-environment node
 */
import { BMI_MIN_AGE, bmiFor, profileBmi } from '@/features/profile/bmi';

describe('bmiFor', () => {
  it('divides the weight by the square of the height', () => {
    expect(bmiFor(70, 175)).toEqual({ value: 22.9, class: 'normal' });
    expect(bmiFor(0, 175)).toBeNull();
    expect(bmiFor(70, 0)).toBeNull();
  });

  it.each([
    [18.4, 'underweight'],
    [18.5, 'normal'],
    [24.9, 'normal'],
    [25, 'preobesity'],
    [29.9, 'preobesity'],
    [30, 'obesity1'],
    [34.9, 'obesity1'],
    [35, 'obesity2'],
    [39.9, 'obesity2'],
    [40, 'obesity3'],
    [52.3, 'obesity3'],
  ])('puts a BMI of %s into the WHO class %s', (value, cls) => {
    // A height of 1 m makes the weight equal to the BMI.
    expect(bmiFor(value, 100)).toEqual({ value, class: cls });
  });

  it('classifies the value rounded to one decimal, as the WHO table is written', () => {
    // 24.96 rounds to 25.0.
    expect(bmiFor(24.96, 100)).toEqual({ value: 25, class: 'preobesity' });
    expect(bmiFor(24.94, 100)).toEqual({ value: 24.9, class: 'normal' });
  });
});

describe('profileBmi', () => {
  const today = '2026-12-07';
  it('is shown to adults from 20 with a weighing only', () => {
    expect(BMI_MIN_AGE).toBe(20);
    const adult = { birthDate: '1990-05-01', heightCm: 165 };
    expect(profileBmi(adult, 60, today)).toEqual({ value: 22, class: 'normal' });
    expect(profileBmi(adult, null, today)).toBeNull();
    expect(profileBmi({ birthDate: '2007-01-01', heightCm: 165 }, 60, today)).toBeNull(); // 19
    expect(profileBmi({ birthDate: '2006-12-07', heightCm: 165 }, 60, today)).not.toBeNull(); // 20
  });
});

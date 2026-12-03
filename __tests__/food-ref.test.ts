import { builtinRef, parseFoodRef, userFoodRef } from '@/lib/food-ref';

describe('food refs', () => {
  it('round-trips built-in and user refs', () => {
    expect(parseFoodRef(builtinRef(123))).toEqual({ kind: 'builtin', id: '123' });
    expect(parseFoodRef(userFoodRef('a-b-c'))).toEqual({ kind: 'food', id: 'a-b-c' });
  });

  it.each(['', 'builtin:', ':1', 'off:123', 'food'])('rejects %p', (ref) => {
    expect(parseFoodRef(ref)).toBeNull();
  });
});

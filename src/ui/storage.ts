const HIGH_SCORE_KEY = 'bloop-cascade-hi';

export function loadHighScore(): number {
  try {
    const value = Number.parseInt(localStorage.getItem(HIGH_SCORE_KEY) ?? '0', 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function saveHighScore(score: number): number {
  const highScore = Math.max(loadHighScore(), score);
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
  } catch {
    // Storage can be disabled; gameplay should still continue.
  }
  return highScore;
}

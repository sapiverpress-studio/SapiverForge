export function createPlayer(AudioClip, onFailure) {
  let active = null;
  const stop = () => {
    if (!active) return;
    active.pause();
    active.currentTime = 0;
    active = null;
  };
  return {
    stop,
    play(path) {
      if (!/^data:audio\/mpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(path)) return;
      stop();
      const clip = active = new AudioClip(path);
      const failed = () => {
        if (active === clip) { stop(); onFailure(); }
      };
      clip.addEventListener('error', failed, {once:true});
      clip.addEventListener('ended', () => { if (active === clip) active = null; }, {once:true});
      Promise.resolve(clip.play()).catch(failed);
    }
  };
}

export function soundCard(word, bank) {
  const letters = [...word].map((letter, i) => ({
    letter, src: bank.overrides?.[word]?.[i] ?? bank.sounds?.[letter]
  }));
  const src = bank.words?.[word];
  // Only show the control once the entire word and all of its sounds are recorded.
  return src && letters.every(item => item.src) ? {src, letters} : null;
}

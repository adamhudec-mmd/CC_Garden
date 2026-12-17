// A poem on a little note (img/note@2x.png): one pinned to the fence under
// the sign at the gate (js/intro.js), one tied to the swing at the tree
// (js/tree.js). Pressing the note takes it down and opens it out as a letter
// in the middle of the screen (img/frame.png), the way the note on the swing
// used to; the X under it, Escape or pressing round it puts it back.

export class PoemNote {
  // button: the note in its place · reader: the pop-up with the letter in it
  constructor(button, reader, { still = () => false } = {}) {
    this.button = button;
    this.reader = reader;
    this.sheet = reader.querySelector('.poem-sheet');
    this.closeBtn = reader.querySelector('.poem-close');
    this.still = still;
    this.flight = null;
    button.addEventListener('click', () => this.open());
    this.closeBtn.addEventListener('click', () => this.close());
    // pressing the veil round the letter puts it back too
    reader.addEventListener('click', (e) => {
      if (e.target === reader) this.close();
    });
    // Escape puts it back, and only that (not leaving the place as well)
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen || e.key !== 'Escape') return;
        e.stopImmediatePropagation();
        this.close();
      },
      true,
    );
  }

  get isOpen() {
    return !this.reader.hidden;
  }

  open() {
    if (this.isOpen) return;
    this.reader.hidden = false;
    this.reader.classList.remove('closing');
    this.flight?.cancel();
    this.flight = this.#fly(this.button.getBoundingClientRect(), false);
    this.closeBtn.focus({ preventScroll: true });
  }

  // `now`: straight away, as the place goes
  close({ now = false } = {}) {
    if (!this.isOpen) return;
    this.flight?.cancel();
    const done = () => {
      this.reader.hidden = true;
      this.reader.classList.remove('closing');
      this.flight = null;
    };
    if (now) return done();
    this.flight = this.#fly(this.button.getBoundingClientRect(), true);
    if (!this.flight) {
      done();
      this.button.focus({ preventScroll: true });
      return;
    }
    this.reader.classList.add('closing');
    this.flight.onfinish = () => {
      done();
      this.button.focus({ preventScroll: true });
    };
  }

  // The letter flies between the note and the middle of the screen.
  #fly(note, back) {
    if (this.still() || !note.width) return null;
    const a = this.sheet.getBoundingClientRect();
    const dx = note.left + note.width / 2 - (a.left + a.width / 2);
    const dy = note.top + note.height / 2 - (a.top + a.height / 2);
    const k = Math.max(0.05, note.width / a.width);
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-12deg)`, opacity: 0.6 };
    const big = { transform: 'none', opacity: 1 };
    return this.sheet.animate(back ? [big, small] : [small, big], {
      duration: back ? 360 : 460,
      easing: back ? 'cubic-bezier(.55,0,.75,.2)' : 'cubic-bezier(.2,.8,.2,1)',
      fill: 'both',
    });
  }
}

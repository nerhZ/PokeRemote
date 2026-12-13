/** Global singleton driving the QuickInspector slide-over drawer across any route. */
class QuickInspectorState {
  name = $state<string | null>(null);
  previous = $state<string | null>(null);
  private lastOpened: string | null = null;

  open(pokemonName: string, opts?: { trackPrevious?: boolean }) {
    const track = opts?.trackPrevious ?? true;
    if (track) {
      if (this.lastOpened && this.lastOpened !== pokemonName) {
        this.previous = this.lastOpened;
      }
      this.lastOpened = pokemonName;
    }
    this.name = pokemonName;
  }

  clearPrevious() {
    this.previous = null;
  }

  close() {
    this.name = null;
  }
}

export const quickInspector = new QuickInspectorState();

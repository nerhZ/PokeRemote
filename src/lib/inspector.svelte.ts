/** Global singleton driving the QuickInspector slide-over drawer across any route. */
class QuickInspectorState {
  name = $state<string | null>(null);

  open(pokemonName: string) {
    this.name = pokemonName;
  }

  close() {
    this.name = null;
  }
}

export const quickInspector = new QuickInspectorState();

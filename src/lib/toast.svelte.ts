export interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

let nextId = 1;
let current = $state<Toast | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;

function clearTimer() {
  if (timer != null) {
    clearTimeout(timer);
    timer = null;
  }
}

export const toast = {
  get current(): Toast | null {
    return current;
  },
  show(
    message: string,
    opts: {
      actionLabel?: string;
      onAction?: () => void;
      duration?: number;
    } = {},
  ) {
    clearTimer();
    current = {
      id: nextId++,
      message,
      actionLabel: opts.actionLabel,
      onAction: opts.onAction,
    };
    timer = setTimeout(() => {
      current = null;
      timer = null;
    }, opts.duration ?? 6000);
  },
  dismiss() {
    clearTimer();
    current = null;
  },
  action() {
    const pending = current;
    this.dismiss();
    pending?.onAction?.();
  },
};

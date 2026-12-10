// Short notification at the bottom right.
class Toast {
  message = $state(null);
  #timer;

  show(message, ms = 1800) {
    this.message = message;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => (this.message = null), ms);
  }
}

export const toast = new Toast();

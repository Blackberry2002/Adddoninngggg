export class ModalFormData {
    constructor() { this.fields = []; }
    title(t) { this._t = t; return this; }
    body(t) { return this; }
    dropdown(l, items, o) { this.fields.push(["dropdown", items, o]); return this; }
    slider(l, a, b, o) { this.fields.push(["slider", [a, b], o]); return this; }
    toggle(l, o) { this.fields.push(["toggle", o]); return this; }
    submitButton(t) { return this; }
    show() { return Promise.resolve({ canceled: true }); }
}

export class ActionFormData {
    constructor() { this.buttons = []; }
    title(t) { this._t = t; return this; }
    body(t) { return this; }
    button(text, icon) { this.buttons.push(text); return this; }
    show() { return Promise.resolve({ canceled: true }); }
}

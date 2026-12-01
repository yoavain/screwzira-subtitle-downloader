// Jest maps "node-notifier" to this file. The real package is ESM-only, and Jest cannot require() it
// without --experimental-vm-modules.
export class WindowsToaster {
    notify(): void {}
    on(): void {}
}

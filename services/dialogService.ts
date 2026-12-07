export interface DialogRequest {
    mode: 'alert' | 'confirm';
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'default' | 'danger' | 'success';
    resolve: (result: boolean) => void;
}

type Listener = (req: DialogRequest) => void;

const listeners = new Set<Listener>();

export const subscribeDialogs = (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const showAlert = (
    message: string,
    options?: { title?: string; confirmLabel?: string; variant?: 'default' | 'danger' | 'success' }
): Promise<boolean> => {
    return new Promise((resolve) => {
        if (listeners.size === 0) {
            resolve(true);
            return;
        }
        const req: DialogRequest = {
            mode: 'alert',
            title: options?.title || 'Dirole',
            message,
            confirmLabel: options?.confirmLabel || 'Entendi',
            variant: options?.variant || 'default',
            resolve,
        };
        listeners.forEach((l) => l(req));
    });
};

export const showConfirm = (
    message: string,
    options?: { title?: string; confirmLabel?: string; cancelLabel?: string; variant?: 'default' | 'danger' }
): Promise<boolean> => {
    return new Promise((resolve) => {
        if (listeners.size === 0) {
            resolve(false);
            return;
        }
        const req: DialogRequest = {
            mode: 'confirm',
            title: options?.title || 'Confirmar ação',
            message,
            confirmLabel: options?.confirmLabel || 'Confirmar',
            cancelLabel: options?.cancelLabel || 'Cancelar',
            variant: options?.variant || 'default',
            resolve,
        };
        listeners.forEach((l) => l(req));
    });
};

declare module 'megajs' {
  export interface MegaAccountInfo {
    type?: number;
    spaceUsed: number;
    spaceTotal: number;
    downloadBandwidthUsed?: number;
    downloadBandwidthTotal?: number;
  }

  export interface MegaFileNode {
    name?: string | null;
    size?: number;
    directory?: boolean;
    timestamp?: number;
    nodeId?: string;
    children?: MegaFileNode[];
    downloadBuffer(options?: { maxConnections?: number }): Promise<Uint8Array>;
    delete(permanent?: boolean): Promise<void>;
    link(options?: boolean): Promise<string>;
  }

  export interface MegaStorageInstance {
    email?: string;
    name?: string;
    ready: Promise<MegaStorageInstance>;
    root: MegaFileNode;
    getAccountInfo(): Promise<MegaAccountInfo>;
    reload(force?: boolean): Promise<MegaFileNode[]>;
    upload(
      opt: string | { name: string; size?: number; allowUploadBuffering?: boolean },
      buffer?: Uint8Array
    ): {
      complete: Promise<MegaFileNode>;
      on(event: 'progress', cb: (info: { bytesLoaded: number; bytesTotal: number }) => void): void;
      on(event: 'error', cb: (err: unknown) => void): void;
    };
    close(): Promise<void>;
  }

  export interface MegaStorageOptions {
    email: string;
    password: string;
    secondFactorCode?: string;
    autologin?: boolean;
    autoload?: boolean;
    keepalive?: boolean;
  }

  export class Storage {
    constructor(options: MegaStorageOptions);
    ready: Promise<MegaStorageInstance>;
    root: MegaFileNode;
    getAccountInfo(): Promise<MegaAccountInfo>;
    reload(force?: boolean): Promise<MegaFileNode[]>;
    upload(
      opt: string | { name: string; size?: number; allowUploadBuffering?: boolean },
      buffer?: Uint8Array
    ): {
      complete: Promise<MegaFileNode>;
      on(event: 'progress', cb: (info: { bytesLoaded: number; bytesTotal: number }) => void): void;
      on(event: 'error', cb: (err: unknown) => void): void;
    };
    close(): Promise<void>;
  }
}

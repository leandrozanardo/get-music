export type AppErrorCode =
  | 'INVALID_URL'
  | 'NO_AUDIO'
  | 'DOWNLOAD_FAILED'
  | 'SPOTIFY_METADATA'
  | 'EMPTY_PLAYLIST'
  | 'PATH_JAIL'
  | 'METADATA_PROVIDER'
  | 'UNSUPPORTED_AUDIO'
  | 'EMPTY_FOLDER'
  | 'UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'TOOL_MISSING'
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'NOT_FOUND'
  | 'BUSY'
  | 'FORBIDDEN'
  | 'INTERNAL';

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: AppErrorCode,
    public readonly status = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

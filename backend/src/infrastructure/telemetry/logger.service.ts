import { Injectable, LoggerService as NestLoggerService } from '@nestjs/common';

@Injectable()
export class AppLogger implements NestLoggerService {
  log(message: unknown, ...optionalParams: unknown[]) {
    console.log(JSON.stringify({ level: 'info', message, params: optionalParams, timestamp: new Date().toISOString() }));
  }

  error(message: unknown, ...optionalParams: unknown[]) {
    console.error(JSON.stringify({ level: 'error', message, params: optionalParams, timestamp: new Date().toISOString() }));
  }

  warn(message: unknown, ...optionalParams: unknown[]) {
    console.warn(JSON.stringify({ level: 'warn', message, params: optionalParams, timestamp: new Date().toISOString() }));
  }

  debug?(message: unknown, ...optionalParams: unknown[]) {
    console.debug(JSON.stringify({ level: 'debug', message, params: optionalParams, timestamp: new Date().toISOString() }));
  }
}

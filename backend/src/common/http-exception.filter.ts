import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";

// Consistent error envelope: { statusCode, message, requestId }.
// Unexpected errors are logged with their stack but never leaked to the client.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exceptions");

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();
    const requestId: string | undefined = req?.id;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = "Internal server error";

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === "string"
          ? body
          : ((body as any)?.message ?? exception.message);
    } else {
      this.logger.error(
        `Unhandled exception on ${req?.method} ${req?.url} (requestId=${requestId})`,
        (exception as Error)?.stack
      );
    }

    res.status(status).json({ statusCode: status, message, requestId });
  }
}

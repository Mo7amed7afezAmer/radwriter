import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { json, urlencoded } from "express";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: false });

  app.setGlobalPrefix("api");
  app.use(helmet({ crossOriginResourcePolicy: false }));

  // audio base64 payloads are large (§12) — generous limit for long dictations
  app.use(json({ limit: "50mb" }));
  app.use(urlencoded({ extended: true, limit: "50mb" }));

  app.enableCors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173",
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false })
  );

  const swagger = new DocumentBuilder()
    .setTitle("RadScribe API")
    .setDescription("Voice-driven, template-aware radiology reporting backend.")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, swagger));

  const port = parseInt(process.env.PORT || "4000", 10);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`RadScribe API on http://localhost:${port}/api  (docs: /docs)`);
}

bootstrap();

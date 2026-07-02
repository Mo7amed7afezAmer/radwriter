import { IsEmail, IsString, Matches, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  password: string;
}

export class RefreshDto {
  @IsString()
  refreshToken: string;
}

export class LogoutDto {
  @IsString()
  refreshToken: string;
}

// Production password policy: >=10 chars with at least one letter and one digit.
export const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{10,}$/;
export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 10 characters and contain a letter and a digit";

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @IsString()
  @Matches(PASSWORD_POLICY, { message: PASSWORD_POLICY_MESSAGE })
  newPassword: string;
}

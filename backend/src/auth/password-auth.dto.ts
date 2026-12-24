import { Equals, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { LOCALES } from "../account/account.dto";
import { EXAM_STATUSES } from "../common/prices";
import { PASSWORD_MAX_LENGTH } from "../common/password-policy";

const NAME = /^[\p{L}][\p{L}\s'ʻʼ‘’`-]*$/u;

/**
 * Saytda ro'yxatdan o'tish (v2): ism, telefon, parol + tasdig'i, imtihon holati, oferta roziligi.
 * Parol qoidasi (katta/kichik harf, raqam) serverda alohida tekshiriladi — aniq xato kodi bilan.
 */
export class PasswordRegisterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Matches(NAME)
  firstName: string;

  /** Familiya majburiy (reytingda bosh harfi ko'rsatiladi). */
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Matches(NAME)
  lastName: string;

  /** "+998 90 123 45 67" yoki "901234567" — serverda +998XXXXXXXXX ga keltiriladi. */
  @IsString()
  @MaxLength(30)
  phone: string;

  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  password: string;

  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  passwordConfirm: string;

  @IsIn(EXAM_STATUSES)
  examStatus: (typeof EXAM_STATUSES)[number];

  /** Oferta va maxfiylik siyosatiga rozilik — majburiy. */
  @Equals(true)
  consent: true;

  @IsOptional()
  @IsIn(LOCALES)
  preferredLanguage?: (typeof LOCALES)[number];

  /** Taklif qilgan foydalanuvchining referal kodi (?ref=...). Noto'g'ri bo'lsa jim e'tiborsiz. */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  ref?: string;
}

/** Telefon + parol bilan kirish (oddiy foydalanuvchi va markaz o'quvchisi). */
/** O'z parolini almashtirish: eski parol bilan. */
export class PasswordChangeDto {
  /** Vaqtinchalik parol bilan kirilgan (majburiy almashtirish) bo'lsa — shart emas. */
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  currentPassword?: string;

  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  newPassword: string;

  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  newPasswordConfirm: string;
}

export class PasswordLoginDto {
  @IsString()
  @MaxLength(30)
  phone: string;

  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  password: string;
}

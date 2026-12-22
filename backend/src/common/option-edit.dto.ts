// Variantlar tahriri so'rovi (DTO) — AI import tekshiruvi va chiqarilgan biletlar uchun umumiy.

import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { MAX_OPTIONS, MIN_OPTIONS, OPTION_MAX_LENGTH } from "./option-plan";

export class OptionTextsDto {
  @IsString()
  @MaxLength(OPTION_MAX_LENGTH)
  cyrl: string;

  @IsString()
  @MaxLength(OPTION_MAX_LENGTH)
  latn: string;

  @IsString()
  @MaxLength(OPTION_MAX_LENGTH)
  ru: string;
}

export class OptionItemDto {
  /** Eski tartibdagi indeks; yangi variant — null. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_OPTIONS - 1)
  from?: number | null;

  @ValidateNested()
  @Type(() => OptionTextsDto)
  text: OptionTextsDto;

  @IsOptional()
  @IsIn(["latn", "cyrl", "ru"])
  lang?: "latn" | "cyrl" | "ru";
}

export class OptionsEditDto {
  @IsArray()
  @ArrayMinSize(MIN_OPTIONS)
  @ArrayMaxSize(MAX_OPTIONS)
  @ValidateNested({ each: true })
  @Type(() => OptionItemDto)
  options: OptionItemDto[];

  /** Yangi tartibdagi to'g'ri javob (admin tanlovi). Berilmasa — eski javob qayta topiladi. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_OPTIONS - 1)
  correctIndex?: number;
}

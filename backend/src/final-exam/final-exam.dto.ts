import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { CERTIFICATE_NUMBER_RE } from "./rules";

export class StartFinalExamDto {
  @IsIn(["Q20", "Q50"])
  type: "Q20" | "Q50";
}

export class FinalAttemptParamDto {
  @IsUUID()
  id: string;
}

export class FinalAnswerDto {
  @IsInt()
  @Min(0)
  @Max(49)
  position: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  optionId: string;
}

export class FinalSkipDto {
  @IsInt()
  @Min(0)
  @Max(49)
  position: number;
}

export class CertificateParamDto {
  @Matches(CERTIFICATE_NUMBER_RE)
  number: string;
}

export class CertificateNameDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName: string;
}

export class AdminFinalExamQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 25;
}

export class AdminFinalUserParamDto {
  @IsUUID()
  userId: string;
}

export class AdminFinalAttemptParamDto {
  @IsUUID()
  attemptId: string;
}

export class AdminFinalResetDto {
  @IsIn(["Q20", "Q50"])
  type: "Q20" | "Q50";
}

/** Admin: imtihonni shaxsan ochish. */
export class AdminFinalGrantDto {
  @IsIn(["1d", "3d", "7d", "until_closed"])
  duration: "1d" | "3d" | "7d" | "until_closed";

  /** Kurs tugatilmagan bo'lsa ham ochish (alohida belgi). */
  @IsOptional()
  @IsBoolean()
  ignoreCourse?: boolean;

  /** Takror bosishdan himoya: klient har amal uchun yangi ID yuboradi. */
  @IsString()
  @Matches(/^[A-Za-z0-9-]{8,64}$/)
  requestId: string;
}

/** Admin: urinishlarni yangilash (20 talik, 50 talik yoki ikkalasi). */
export class AdminFinalRefreshDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @IsIn(["Q20", "Q50"], { each: true })
  types: ("Q20" | "Q50")[];

  @IsString()
  @Matches(/^[A-Za-z0-9-]{8,64}$/)
  requestId: string;
}

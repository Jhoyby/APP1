import { IsString, Length } from 'class-validator';

export class AskAiDto {
  @IsString()
  @Length(3, 500, { message: 'La question doit contenir entre 3 et 500 caractères.' })
  question!: string;
}

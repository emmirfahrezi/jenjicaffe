import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { AuthService } from '../../auth.service';
import { LoginDto } from '../../core/dto/login.dto';
import { RegisterDto } from '../../core/dto/register.dto';
import { AuthResponseDto } from '../../core/dto/auth-response.dto';
import {
  OfflineApproverDto,
  RefreshTokenDto,
  VerifyPinDto,
} from '../../core/dto/pin-auth.dto';
import { Public } from '../../../../common/decorators/public.decorator';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { ApiSuccessResponse } from '../../../../common/decorators/api-response.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { JwtPayload } from '../../core/interfaces/jwt-payload.interface';

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
    const isProduction = process.env.NODE_ENV === 'production';

    res.cookie('Authentication', accessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.cookie('Refresh', refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response) {
    const isProduction = process.env.NODE_ENV === 'production';
    const expiredCookieOptions = {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax' as const,
      expires: new Date(0),
    };

    res.cookie('Authentication', '', expiredCookieOptions);
    res.cookie('Refresh', '', expiredCookieOptions);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User login (sets HttpOnly Authentication & Refresh cookies)' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body() loginDto: LoginDto,
    @Headers('x-device-id') deviceId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { access_token, refresh_token, user } = await this.authService.login(loginDto, deviceId);
    this.setAuthCookies(res, access_token, refresh_token);
    return { user };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token from HttpOnly cookie and issue fresh cookies' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 401, description: 'Invalid or revoked refresh token' })
  async refresh(
    @Req() req: Request,
    @Body() body: RefreshTokenDto | undefined,
    @Headers('x-device-id') deviceId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const refreshToken = req.cookies?.Refresh || body?.refresh_token;
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const { access_token, refresh_token, user } = await this.authService.refresh(
      refreshToken,
      deviceId,
    );
    this.setAuthCookies(res, access_token, refresh_token);
    return { user };
  }

  @Post('register')
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.USER.ADD)
  @ApiOperation({ summary: 'Register new staff account (Admin/Management only)' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async register(@Body() registerDto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(registerDto);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile, station & permissions' })
  async me(@GetUser() user: JwtPayload) {
    return user;
  }

  @Get('offline-approvers')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get safe PBKDF2 offline PIN verifiers for POS PWA void authorization',
  })
  async getOfflineApprovers(): Promise<OfflineApproverDto[]> {
    return this.authService.getOfflineApprovers();
  }

  @Post('verify-pin')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit supervisor PIN for station-scoped void authorization' })
  @ApiResponse({ status: 403, description: 'Invalid PIN or insufficient station authority' })
  async verifyPin(@Body() dto: VerifyPinDto) {
    return this.authService.verifyApproverPin(dto.pin, dto.required_station);
  }

  @Post('logout')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User logout and revoke refresh token' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  async logout(
    @GetUser() user: JwtPayload,
    @Req() req: Request,
    @Headers('x-device-id') deviceId: string | undefined,
    @Body() body: RefreshTokenDto | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.Refresh || body?.refresh_token;
    await this.authService.logout(user.userId, refreshToken, deviceId);
    this.clearAuthCookies(res);
    return { message: 'Logout successful' };
  }
}

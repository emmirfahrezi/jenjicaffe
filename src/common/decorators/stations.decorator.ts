import { SetMetadata } from '@nestjs/common';
import { Station } from '@prisma/client';

export const STATIONS_KEY = 'stations';
export const Stations = (...stations: Station[]) => SetMetadata(STATIONS_KEY, stations);

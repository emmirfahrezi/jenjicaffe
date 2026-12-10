import { PrismaClient, Station, ZoneType, TableStatus } from '@prisma/client';

export const seedCafeMaster = async (prisma: PrismaClient, ownerUserId: number) => {
  console.log('☕ Seeding system settings, zones, tables, menus & raw materials...');

  // 1. System Settings (Modal 200rb, Budget Purchasing 5jt/bln, Biru Statement)
  await prisma.systemSetting.createMany({
    data: [
      {
        key: 'DEFAULT_OPENING_CASH',
        value: 200000,
        description: 'Modal awal laci kasir default (Rp 200.000), bukan omzet',
        updated_by_id: ownerUserId,
      },
      {
        key: 'MONTHLY_PURCHASING_BUDGET',
        value: 5000000,
        description: 'Batas plafon budget purchasing bulanan (Rp 5.000.000)',
        updated_by_id: ownerUserId,
      },
      {
        key: 'PURCHASING_WARNING_PERCENT',
        value: 80,
        description: 'Persentase peringatan mendekati limit budget purchasing',
        updated_by_id: ownerUserId,
      },
      {
        key: 'TAX_PERCENT',
        value: 10,
        description: 'Persentase pajak restoran (PB1)',
        updated_by_id: ownerUserId,
      },
      {
        key: 'SERVICE_CHARGE_PERCENT',
        value: 0,
        description: 'Persentase service charge',
        updated_by_id: ownerUserId,
      },
      {
        key: 'CAFE_TIMEZONE',
        value: 'Asia/Jakarta',
        description: 'Zona waktu operasional laporan harian & budget bulanan',
        updated_by_id: ownerUserId,
      },
      {
        key: 'BRAND_THEME',
        value: {
          name: 'Biru Statement',
          primaryColor: '#1D4ED8',
          secondaryColor: '#0F172A',
          accentColor: '#38BDF8',
        },
        description: 'Identitas warna visual website & PWA cafe',
        updated_by_id: ownerUserId,
      },
    ],
  });

  // 2. Zones (Non-Smoking & Smoking)
  const nonSmokingZone = await prisma.zone.create({
    data: {
      name: 'Area Non-Smoking Indoor',
      type: ZoneType.NON_SMOKING,
      description: 'Ruangan ber-AC bebas asap rokok',
      sort_order: 1,
    },
  });

  const smokingZone = await prisma.zone.create({
    data: {
      name: 'Area Smoking Outdoor',
      type: ZoneType.SMOKING,
      description: 'Area teras terbuka ramah perokok',
      sort_order: 2,
    },
  });

  // 3. Tables
  await prisma.cafeTable.createMany({
    data: [
      { zone_id: nonSmokingZone.id, code: 'NS-01', name: 'Meja Non-Smoking 1', capacity: 2, pos_x: 1, pos_y: 1, status: TableStatus.AVAILABLE },
      { zone_id: nonSmokingZone.id, code: 'NS-02', name: 'Meja Non-Smoking 2', capacity: 4, pos_x: 2, pos_y: 1, status: TableStatus.AVAILABLE },
      { zone_id: nonSmokingZone.id, code: 'NS-03', name: 'Meja Non-Smoking 3', capacity: 4, pos_x: 1, pos_y: 2, status: TableStatus.AVAILABLE },
      { zone_id: nonSmokingZone.id, code: 'NS-04', name: 'Meja Non-Smoking 4', capacity: 6, pos_x: 2, pos_y: 2, status: TableStatus.AVAILABLE },
      { zone_id: smokingZone.id, code: 'SM-01', name: 'Meja Smoking 1', capacity: 2, pos_x: 1, pos_y: 1, status: TableStatus.AVAILABLE },
      { zone_id: smokingZone.id, code: 'SM-02', name: 'Meja Smoking 2', capacity: 4, pos_x: 2, pos_y: 1, status: TableStatus.AVAILABLE },
      { zone_id: smokingZone.id, code: 'SM-03', name: 'Meja Smoking 3', capacity: 4, pos_x: 1, pos_y: 2, status: TableStatus.AVAILABLE },
    ],
  });

  // 4. Menu Categories & Menu Items (including Limited Stock Items)
  const coffeeCat = await prisma.menuCategory.create({
    data: { name: 'Signature Coffee', slug: 'signature-coffee', station: Station.BAR, sort_order: 1 },
  });
  const pastryCat = await prisma.menuCategory.create({
    data: { name: 'Artisan Pastry', slug: 'artisan-pastry', station: Station.KITCHEN, sort_order: 2 },
  });
  const mainCat = await prisma.menuCategory.create({
    data: { name: 'Main Course', slug: 'main-course', station: Station.KITCHEN, sort_order: 3 },
  });

  await prisma.menuItem.createMany({
    data: [
      {
        category_id: coffeeCat.id,
        sku: 'BAR-COF-001',
        name: 'Es Kopi Susu Jenji',
        slug: 'es-kopi-susu-jenji',
        description: 'Espresso house blend dengan susu segar dan gula aren pilihan',
        price: 28000,
        station: Station.BAR,
        is_limited_stock: false,
        current_stock: 0,
        low_stock_threshold: 5,
      },
      {
        category_id: coffeeCat.id,
        sku: 'BAR-COF-002',
        name: 'Blue Statement Latte',
        slug: 'blue-statement-latte',
        description: 'Signature latte warna biru butterfly pea dengan vanilla cream',
        price: 34000,
        station: Station.BAR,
        is_limited_stock: true,
        current_stock: 15,
        low_stock_threshold: 5,
      },
      {
        category_id: pastryCat.id,
        sku: 'KIT-PAS-001',
        name: 'Butter Croissant',
        slug: 'butter-croissant',
        description: 'Croissant panggang harian terbatas dengan butter Prancis',
        price: 26000,
        station: Station.KITCHEN,
        is_limited_stock: true,
        current_stock: 8,
        low_stock_threshold: 3,
      },
      {
        category_id: mainCat.id,
        sku: 'KIT-MAN-001',
        name: 'Chicken Katsu Curry Rice',
        slug: 'chicken-katsu-curry-rice',
        description: 'Nasi hangat dengan chicken katsu renyah dan saus kari Jepang',
        price: 45000,
        station: Station.KITCHEN,
        is_limited_stock: true,
        current_stock: 12,
        low_stock_threshold: 4,
      },
    ],
  });

  // 5. Raw Materials (Bahan Baku Sederhana per Divisi)
  await prisma.rawMaterial.createMany({
    data: [
      {
        sku: 'RM-BAR-001',
        name: 'Biji Kopi House Blend Arabika',
        station: Station.BAR,
        unit: 'kg',
        current_stock: 5.0,
        min_stock_threshold: 2.0,
        last_unit_cost: 240000,
      },
      {
        sku: 'RM-BAR-002',
        name: 'Susu Fresh Milk 1L',
        station: Station.BAR,
        unit: 'liter',
        current_stock: 12.0,
        min_stock_threshold: 4.0,
        last_unit_cost: 24000,
      },
      {
        sku: 'RM-KIT-001',
        name: 'Fillet Dada Ayam',
        station: Station.KITCHEN,
        unit: 'kg',
        current_stock: 4.5,
        min_stock_threshold: 2.0,
        last_unit_cost: 65000,
      },
      {
        sku: 'RM-KIT-002',
        name: 'Butter Unsalted Pastry',
        station: Station.KITCHEN,
        unit: 'pack',
        current_stock: 6.0,
        min_stock_threshold: 2.0,
        last_unit_cost: 55000,
      },
    ],
  });

  console.log('✅ Cafe master data seeded');
};

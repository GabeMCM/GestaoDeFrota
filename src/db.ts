import { MongoClient, Db, ObjectId } from "mongodb";
import { hashPassword } from "./auth.ts";

export interface UserDoc {
  _id?: ObjectId | string;
  name: string;
  email: string;
  passwordHash: string;
  role: "admin" | "driver";
  phone?: string;
  active: boolean;
  createdAt: Date;
}

export interface VehicleDoc {
  _id?: ObjectId | string;
  plate: string;
  model: string;
  brand?: string;
  year?: number;
  currentKm: number;
  active: boolean;
  createdAt: Date;
}

export interface ShiftRecordDoc {
  _id?: ObjectId | string;
  driverId: string;
  driverName: string;
  vehicleId: string;
  vehiclePlate: string;
  vehicleModel: string;
  startDateTime: string; // ISO ou YYYY-MM-DDTHH:mm
  endDateTime: string;   // ISO ou YYYY-MM-DDTHH:mm
  startKm: number;
  endKm: number;
  distanceKm: number;
  fuelSpent: number;     // R$ gasto com combustível
  fuelLiters?: number;   // Litros abastecidos (opcional)
  gasStation?: string;   // Posto de combustível
  notes?: string;        // Observações
  createdAt: Date;
}

let dbInstance: Db | null = null;
let clientInstance: MongoClient | null = null;

// Fallback in-memory para desenvolvimento local imediato caso MongoDB Atlas ainda não tenha URI configurada
class InMemoryStore {
  users: UserDoc[] = [];
  vehicles: VehicleDoc[] = [];
  records: ShiftRecordDoc[] = [];

  constructor() {
    this.seed();
  }

  async seed() {
    const adminPass = await hashPassword(Deno.env.get("INITIAL_ADMIN_PASSWORD") || "admin123");
    const driverPass = await hashPassword("motorista123");
    
    this.users = [
      {
        _id: "usr_admin_1",
        name: Deno.env.get("INITIAL_ADMIN_NAME") || "Administrador Geral",
        email: (Deno.env.get("INITIAL_ADMIN_EMAIL") || "admin@frota.com").toLowerCase(),
        passwordHash: adminPass,
        role: "admin",
        phone: "(11) 98888-0000",
        active: true,
        createdAt: new Date(),
      },
      {
        _id: "usr_driver_1",
        name: "Carlos Silveira",
        email: "carlos@frota.com",
        passwordHash: driverPass,
        role: "driver",
        phone: "(11) 97777-1111",
        active: true,
        createdAt: new Date(),
      },
      {
        _id: "usr_driver_2",
        name: "Marcos Andrade",
        email: "marcos@frota.com",
        passwordHash: driverPass,
        role: "driver",
        phone: "(11) 97777-2222",
        active: true,
        createdAt: new Date(),
      }
    ];

    this.vehicles = [
      {
        _id: "veh_1",
        plate: "BRA2E19",
        model: "Fiorino 1.4 EVO",
        brand: "Fiat",
        year: 2022,
        currentKm: 45200,
        active: true,
        createdAt: new Date(),
      },
      {
        _id: "veh_2",
        plate: "RQN4A88",
        model: "Strada Freedom",
        brand: "Fiat",
        year: 2023,
        currentKm: 28400,
        active: true,
        createdAt: new Date(),
      },
      {
        _id: "veh_3",
        plate: "GEC9B40",
        model: "Gol 1.0 MPI",
        brand: "Volkswagen",
        year: 2021,
        currentKm: 62100,
        active: true,
        createdAt: new Date(),
      }
    ];

    // Registros de exemplo para já alimentar o dashboard executivo
    const now = new Date();
    const todayStr = now.toISOString().split("T")[0];
    
    // Data de 35 dias atrás (mês anterior/retrasado) para teste do botão de expurgo
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 40);
    const pastStr = pastDate.toISOString().split("T")[0];

    this.records = [
      {
        _id: "rec_1",
        driverId: "usr_driver_1",
        driverName: "Carlos Silveira",
        vehicleId: "veh_1",
        vehiclePlate: "BRA2E19",
        vehicleModel: "Fiorino 1.4 EVO",
        startDateTime: `${todayStr}T07:30`,
        endDateTime: `${todayStr}T17:15`,
        startKm: 45050,
        endKm: 45200,
        distanceKm: 150,
        fuelSpent: 120.00,
        fuelLiters: 20.5,
        gasStation: "Posto Ipiranga Av. Central",
        notes: "Entregas na rota norte concluídas sem intercorrências.",
        createdAt: new Date(),
      },
      {
        _id: "rec_2",
        driverId: "usr_driver_2",
        driverName: "Marcos Andrade",
        vehicleId: "veh_2",
        vehiclePlate: "RQN4A88",
        vehicleModel: "Strada Freedom",
        startDateTime: `${todayStr}T08:00`,
        endDateTime: `${todayStr}T18:00`,
        startKm: 28210,
        endKm: 28400,
        distanceKm: 190,
        fuelSpent: 165.50,
        fuelLiters: 28.0,
        gasStation: "Posto Shell Marginal",
        notes: "Abastecido no final do turno.",
        createdAt: new Date(),
      },
      {
        _id: "rec_past",
        driverId: "usr_driver_1",
        driverName: "Carlos Silveira",
        vehicleId: "veh_1",
        vehiclePlate: "BRA2E19",
        vehicleModel: "Fiorino 1.4 EVO",
        startDateTime: `${pastStr}T08:00`,
        endDateTime: `${pastStr}T17:00`,
        startKm: 42100,
        endKm: 42250,
        distanceKm: 150,
        fuelSpent: 110.00,
        fuelLiters: 19.0,
        gasStation: "Posto BR Rodovia",
        notes: "Registro antigo de demonstração de mês anterior.",
        createdAt: pastDate,
      }
    ];
  }
}

export const inMemory = new InMemoryStore();
let isUsingMongoDB = false;

/**
 * Conecta ao MongoDB Atlas se a URI estiver presente
 */
export async function initDb(): Promise<void> {
  const uri = Deno.env.get("MONGODB_URI");
  const dbName = Deno.env.get("DB_NAME") || "gestao_frota";

  if (!uri || uri.includes("<usuario>") || uri.includes("xxxxx")) {
    console.log("ℹ️ [DB] MONGODB_URI não fornecido ou contém placeholders. Iniciando com armazenamento em memória ativo.");
    isUsingMongoDB = false;
    return;
  }

  try {
    console.log("⏳ [DB] Conectando ao MongoDB Atlas...");
    clientInstance = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    await clientInstance.connect();
    dbInstance = clientInstance.db(dbName);
    isUsingMongoDB = true;
    console.log(`✅ [DB] Conectado com sucesso ao MongoDB Atlas: banco '${dbName}'`);

    // Criar índices essenciais
    await dbInstance.collection("users").createIndex({ email: 1 }, { unique: true });
    await dbInstance.collection("vehicles").createIndex({ plate: 1 }, { unique: true });
    await dbInstance.collection("records").createIndex({ startDateTime: -1 });
    await dbInstance.collection("records").createIndex({ driverId: 1 });
    await dbInstance.collection("records").createIndex({ vehicleId: 1 });

    // Seed inicial no Mongo se a base estiver vazia
    await seedMongo(dbInstance);
  } catch (err) {
    console.error("⚠️ [DB] Erro ao conectar ao MongoDB Atlas:", (err as Error).message);
    console.log("ℹ️ [DB] Alternando para modo em memória local para garantir disponibilidade da aplicação.");
    isUsingMongoDB = false;
  }
}

async function seedMongo(db: Db) {
  const usersCount = await db.collection("users").countDocuments();
  if (usersCount === 0) {
    const adminPass = await hashPassword(Deno.env.get("INITIAL_ADMIN_PASSWORD") || "admin123");
    const driverPass = await hashPassword("motorista123");

    await db.collection("users").insertMany([
      {
        name: Deno.env.get("INITIAL_ADMIN_NAME") || "Administrador Geral",
        email: (Deno.env.get("INITIAL_ADMIN_EMAIL") || "admin@frota.com").toLowerCase(),
        passwordHash: adminPass,
        role: "admin",
        phone: "(11) 98888-0000",
        active: true,
        createdAt: new Date(),
      },
      {
        name: "Carlos Silveira",
        email: "carlos@frota.com",
        passwordHash: driverPass,
        role: "driver",
        phone: "(11) 97777-1111",
        active: true,
        createdAt: new Date(),
      }
    ]);
    console.log("✅ [DB] Usuários padrão inseridos no MongoDB Atlas.");
  }

  const vehiclesCount = await db.collection("vehicles").countDocuments();
  if (vehiclesCount === 0) {
    await db.collection("vehicles").insertMany([
      {
        plate: "BRA2E19",
        model: "Fiorino 1.4 EVO",
        brand: "Fiat",
        year: 2022,
        currentKm: 45200,
        active: true,
        createdAt: new Date(),
      },
      {
        plate: "RQN4A88",
        model: "Strada Freedom",
        brand: "Fiat",
        year: 2023,
        currentKm: 28400,
        active: true,
        createdAt: new Date(),
      }
    ]);
    console.log("✅ [DB] Veículos padrão inseridos no MongoDB Atlas.");
  }
}

export function isDbMongo(): boolean {
  return isUsingMongoDB && dbInstance !== null;
}

export function getDb(): Db {
  if (!dbInstance) {
    throw new Error("MongoDB não está inicializado.");
  }
  return dbInstance;
}

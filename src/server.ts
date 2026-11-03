import { Hono } from "hono";
import { cors } from "hono/cors";
import { ObjectId } from "mongodb";
import { initDb, isDbMongo, getDb, inMemory, ShiftRecordDoc, VehicleDoc, UserDoc } from "./db.ts";
import { createToken, verifyToken, hashPassword, comparePassword, TokenPayload } from "./auth.ts";

const app = new Hono();

// Habilitar CORS
app.use("*", cors());

// Middleware de Autenticação
async function authMiddleware(c: any, next: () => Promise<void>) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Acesso não autorizado. Faça login." }, 401);
  }

  const token = authHeader.substring(7);
  const user = await verifyToken(token);
  if (!user) {
    return c.json({ error: "Sessão expirada ou inválida." }, 401);
  }

  c.set("user", user);
  await next();
}

// Middleware de Administrador
async function adminMiddleware(c: any, next: () => Promise<void>) {
  const user = c.get("user") as TokenPayload;
  if (!user || user.role !== "admin") {
    return c.json({ error: "Acesso restrito para administradores." }, 403);
  }
  await next();
}

/* ========================================================================= */
/*                          ROTAS DE STATUS E SAÚDE                          */
/* ========================================================================= */
app.get("/api/status", (c) => {
  return c.json({
    status: "online",
    dbEngine: isDbMongo() ? "MongoDB Atlas" : "In-Memory / Fallback",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

/* ========================================================================= */
/*                           ROTAS DE AUTENTICAÇÃO                           */
/* ========================================================================= */
app.post("/api/auth/login", async (c) => {
  try {
    const { email, password } = await c.req.json();
    if (!email || !password) {
      return c.json({ error: "Informe e-mail e senha." }, 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    let userFound: UserDoc | null = null;

    if (isDbMongo()) {
      const db = getDb();
      userFound = await db.collection<UserDoc>("users").findOne({ email: cleanEmail });
    } else {
      userFound = inMemory.users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
    }

    if (!userFound || !userFound.active) {
      return c.json({ error: "Credenciais inválidas ou usuário inativo." }, 401);
    }

    const match = await comparePassword(password, userFound.passwordHash);
    if (!match) {
      return c.json({ error: "Credenciais inválidas." }, 401);
    }

    const userId = userFound._id ? userFound._id.toString() : "";
    const token = await createToken({
      userId,
      name: userFound.name,
      email: userFound.email,
      role: userFound.role,
    });

    return c.json({
      token,
      user: {
        id: userId,
        name: userFound.name,
        email: userFound.email,
        role: userFound.role,
        phone: userFound.phone,
      },
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.get("/api/auth/me", authMiddleware, (c) => {
  const user = c.get("user") as TokenPayload;
  return c.json({ user });
});

/* ========================================================================= */
/*                             ROTAS DE VEÍCULOS                             */
/* ========================================================================= */
app.get("/api/vehicles", authMiddleware, async (c) => {
  try {
    if (isDbMongo()) {
      const db = getDb();
      const vehicles = await db.collection<VehicleDoc>("vehicles").find({ active: true }).sort({ model: 1 }).toArray();
      return c.json(vehicles);
    } else {
      const vehicles = inMemory.vehicles.filter((v) => v.active);
      return c.json(vehicles);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.post("/api/vehicles", authMiddleware, adminMiddleware, async (c) => {
  try {
    const { plate, model, brand, year, currentKm } = await c.req.json();
    if (!plate || !model) {
      return c.json({ error: "Placa e modelo são obrigatórios." }, 400);
    }

    const cleanPlate = plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

    const newVehicle: VehicleDoc = {
      plate: cleanPlate,
      model: model.trim(),
      brand: brand ? brand.trim() : "",
      year: year ? parseInt(year, 10) : undefined,
      currentKm: currentKm ? parseFloat(currentKm) : 0,
      active: true,
      createdAt: new Date(),
    };

    if (isDbMongo()) {
      const db = getDb();
      const exists = await db.collection<VehicleDoc>("vehicles").findOne({ plate: cleanPlate });
      if (exists) {
        return c.json({ error: "Já existe um veículo com esta placa." }, 400);
      }
      const result = await db.collection<VehicleDoc>("vehicles").insertOne(newVehicle);
      return c.json({ ...newVehicle, _id: result.insertedId }, 201);
    } else {
      const exists = inMemory.vehicles.find((v) => v.plate === cleanPlate);
      if (exists) {
        return c.json({ error: "Já existe um veículo com esta placa." }, 400);
      }
      newVehicle._id = `veh_${Date.now()}`;
      inMemory.vehicles.push(newVehicle);
      return c.json(newVehicle, 201);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.put("/api/vehicles/:id", authMiddleware, adminMiddleware, async (c) => {
  try {
    const id = c.req.param("id");
    const { model, brand, year, currentKm, active } = await c.req.json();

    if (isDbMongo()) {
      const db = getDb();
      const updateData: any = {};
      if (model !== undefined) updateData.model = model;
      if (brand !== undefined) updateData.brand = brand;
      if (year !== undefined) updateData.year = parseInt(year, 10);
      if (currentKm !== undefined) updateData.currentKm = parseFloat(currentKm);
      if (active !== undefined) updateData.active = Boolean(active);

      await db.collection("vehicles").updateOne({ _id: new ObjectId(id) }, { $set: updateData });
      return c.json({ message: "Veículo atualizado com sucesso." });
    } else {
      const vehicle = inMemory.vehicles.find((v) => v._id === id);
      if (!vehicle) return c.json({ error: "Veículo não encontrado." }, 404);
      if (model !== undefined) vehicle.model = model;
      if (brand !== undefined) vehicle.brand = brand;
      if (year !== undefined) vehicle.year = parseInt(year, 10);
      if (currentKm !== undefined) vehicle.currentKm = parseFloat(currentKm);
      if (active !== undefined) vehicle.active = Boolean(active);
      return c.json({ message: "Veículo atualizado com sucesso." });
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.delete("/api/vehicles/:id", authMiddleware, adminMiddleware, async (c) => {
  try {
    const id = c.req.param("id");
    if (isDbMongo()) {
      const db = getDb();
      await db.collection("vehicles").deleteOne({ _id: new ObjectId(id) });
    } else {
      inMemory.vehicles = inMemory.vehicles.filter((v) => v._id !== id);
    }
    return c.json({ message: "Veículo removido com sucesso." });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*                      ROTAS DE USUÁRIOS / MOTORISTAS                       */
/* ========================================================================= */
app.get("/api/users", authMiddleware, adminMiddleware, async (c) => {
  try {
    if (isDbMongo()) {
      const db = getDb();
      const users = await db.collection<UserDoc>("users").find({}, { projection: { passwordHash: 0 } }).sort({ name: 1 }).toArray();
      return c.json(users);
    } else {
      const users = inMemory.users.map(({ passwordHash, ...rest }) => rest);
      return c.json(users);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.post("/api/users", authMiddleware, adminMiddleware, async (c) => {
  try {
    const { name, email, password, role, phone } = await c.req.json();
    if (!name || !email || !password) {
      return c.json({ error: "Nome, e-mail e senha são obrigatórios." }, 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const passwordHash = await hashPassword(password);

    const newUser: UserDoc = {
      name: name.trim(),
      email: cleanEmail,
      passwordHash,
      role: role === "admin" ? "admin" : "driver",
      phone: phone ? phone.trim() : "",
      active: true,
      createdAt: new Date(),
    };

    if (isDbMongo()) {
      const db = getDb();
      const exists = await db.collection<UserDoc>("users").findOne({ email: cleanEmail });
      if (exists) {
        return c.json({ error: "Já existe um usuário cadastrado com este e-mail." }, 400);
      }
      const res = await db.collection<UserDoc>("users").insertOne(newUser);
      const { passwordHash: _, ...userSafe } = newUser;
      return c.json({ ...userSafe, _id: res.insertedId }, 201);
    } else {
      const exists = inMemory.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (exists) {
        return c.json({ error: "Já existe um usuário cadastrado com este e-mail." }, 400);
      }
      newUser._id = `usr_${Date.now()}`;
      inMemory.users.push(newUser);
      const { passwordHash: _, ...userSafe } = newUser;
      return c.json(userSafe, 201);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.delete("/api/users/:id", authMiddleware, adminMiddleware, async (c) => {
  try {
    const id = c.req.param("id");
    const currentUser = c.get("user") as TokenPayload;
    if (currentUser.userId === id) {
      return c.json({ error: "Não é permitido excluir o próprio usuário logado." }, 400);
    }

    if (isDbMongo()) {
      const db = getDb();
      await db.collection("users").deleteOne({ _id: new ObjectId(id) });
    } else {
      inMemory.users = inMemory.users.filter((u) => u._id !== id);
    }
    return c.json({ message: "Usuário removido com sucesso." });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*                       LANÇAMENTOS DE SERVIÇO / KM                         */
/* ========================================================================= */
app.get("/api/records", authMiddleware, async (c) => {
  try {
    const user = c.get("user") as TokenPayload;
    const { month, driverId, vehicleId, limit } = c.req.query();

    let query: any = {};

    // Motoristas só enxergam seus próprios lançamentos, administradores veem todos
    if (user.role === "driver") {
      query.driverId = user.userId;
    } else if (driverId && driverId !== "all") {
      query.driverId = driverId;
    }

    if (vehicleId && vehicleId !== "all") {
      query.vehicleId = vehicleId;
    }

    // Filtro por mês no formato "YYYY-MM"
    if (month && month !== "all") {
      query.startDateTime = { $regex: `^${month}` };
    }

    let records: ShiftRecordDoc[] = [];

    if (isDbMongo()) {
      const db = getDb();
      let cursor = db.collection<ShiftRecordDoc>("records").find(query).sort({ startDateTime: -1 });
      if (limit) {
        cursor = cursor.limit(parseInt(limit, 10));
      }
      records = await cursor.toArray();
    } else {
      records = inMemory.records.filter((r) => {
        if (query.driverId && r.driverId !== query.driverId) return false;
        if (query.vehicleId && r.vehicleId !== query.vehicleId) return false;
        if (month && month !== "all" && !r.startDateTime.startsWith(month)) return false;
        return true;
      });
      records.sort((a, b) => b.startDateTime.localeCompare(a.startDateTime));
      if (limit) {
        records = records.slice(0, parseInt(limit, 10));
      }
    }

    return c.json(records);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.post("/api/records", authMiddleware, async (c) => {
  try {
    const user = c.get("user") as TokenPayload;
    const {
      vehicleId,
      startDateTime,
      endDateTime,
      startKm,
      endKm,
      fuelSpent,
      fuelLiters,
      gasStation,
      notes,
    } = await c.req.json();

    if (!vehicleId || !startDateTime || startKm === undefined || endKm === undefined) {
      return c.json({ error: "Veículo, Data/Hora de início, Km Inicial e Km Final são obrigatórios." }, 400);
    }

    const numStartKm = parseFloat(startKm);
    const numEndKm = parseFloat(endKm);

    if (isNaN(numStartKm) || isNaN(numEndKm)) {
      return c.json({ error: "Quilometragem inválida." }, 400);
    }

    if (numEndKm < numStartKm) {
      return c.json({ error: "O Km Final não pode ser menor que o Km Inicial." }, 400);
    }

    const distanceKm = Math.round((numEndKm - numStartKm) * 10) / 10;
    const numFuelSpent = fuelSpent ? parseFloat(fuelSpent) : 0;
    const numFuelLiters = fuelLiters ? parseFloat(fuelLiters) : 0;

    // Buscar dados do veículo para desnormalização rápida (desempenho otimizado em relatórios)
    let vehiclePlate = "VEICULO";
    let vehicleModel = "";

    if (isDbMongo()) {
      const db = getDb();
      let v = null;
      try {
        v = await db.collection<VehicleDoc>("vehicles").findOne({ _id: new ObjectId(vehicleId) });
      } catch (_e) {
        v = await db.collection<VehicleDoc>("vehicles").findOne({ plate: vehicleId });
      }
      if (v) {
        vehiclePlate = v.plate;
        vehicleModel = v.model;
        // Atualiza km atual do veículo se maior
        if (numEndKm > v.currentKm) {
          await db.collection("vehicles").updateOne({ _id: v._id }, { $set: { currentKm: numEndKm } });
        }
      }
    } else {
      const v = inMemory.vehicles.find((veh) => veh._id === vehicleId || veh.plate === vehicleId);
      if (v) {
        vehiclePlate = v.plate;
        vehicleModel = v.model;
        if (numEndKm > v.currentKm) {
          v.currentKm = numEndKm;
        }
      }
    }

    const record: ShiftRecordDoc = {
      driverId: user.userId,
      driverName: user.name,
      vehicleId,
      vehiclePlate,
      vehicleModel,
      startDateTime,
      endDateTime: endDateTime || startDateTime,
      startKm: numStartKm,
      endKm: numEndKm,
      distanceKm,
      fuelSpent: numFuelSpent,
      fuelLiters: numFuelLiters,
      gasStation: gasStation ? gasStation.trim() : "",
      notes: notes ? notes.trim() : "",
      createdAt: new Date(),
    };

    if (isDbMongo()) {
      const db = getDb();
      const res = await db.collection<ShiftRecordDoc>("records").insertOne(record);
      return c.json({ ...record, _id: res.insertedId }, 201);
    } else {
      record._id = `rec_${Date.now()}`;
      inMemory.records.unshift(record);
      return c.json(record, 201);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.delete("/api/records/:id", authMiddleware, async (c) => {
  try {
    const id = c.req.param("id");
    const user = c.get("user") as TokenPayload;

    if (isDbMongo()) {
      const db = getDb();
      const query: any = { _id: new ObjectId(id) };
      // Motorista comum só pode apagar o seu próprio registro
      if (user.role !== "admin") {
        query.driverId = user.userId;
      }
      const res = await db.collection("records").deleteOne(query);
      if (res.deletedCount === 0) {
        return c.json({ error: "Registro não encontrado ou sem permissão para exclusão." }, 404);
      }
    } else {
      const idx = inMemory.records.findIndex((r) => r._id === id);
      if (idx === -1) return c.json({ error: "Registro não encontrado." }, 404);
      if (user.role !== "admin" && inMemory.records[idx].driverId !== user.userId) {
        return c.json({ error: "Sem permissão para excluir este registro." }, 403);
      }
      inMemory.records.splice(idx, 1);
    }

    return c.json({ message: "Lançamento excluído com sucesso." });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*                      RELATÓRIOS, MÉDIAS E CÁLCULOS                        */
/* ========================================================================= */
app.get("/api/reports/summary", authMiddleware, async (c) => {
  try {
    const user = c.get("user") as TokenPayload;
    const { month, driverId, vehicleId } = c.req.query();

    let records: ShiftRecordDoc[] = [];

    if (isDbMongo()) {
      const db = getDb();
      let query: any = {};
      if (user.role === "driver") {
        query.driverId = user.userId;
      } else if (driverId && driverId !== "all") {
        query.driverId = driverId;
      }
      if (vehicleId && vehicleId !== "all") {
        query.vehicleId = vehicleId;
      }
      if (month && month !== "all") {
        query.startDateTime = { $regex: `^${month}` };
      }
      records = await db.collection<ShiftRecordDoc>("records").find(query).toArray();
    } else {
      records = inMemory.records.filter((r) => {
        if (user.role === "driver" && r.driverId !== user.userId) return false;
        if (driverId && driverId !== "all" && r.driverId !== driverId) return false;
        if (vehicleId && vehicleId !== "all" && r.vehicleId !== vehicleId) return false;
        if (month && month !== "all" && !r.startDateTime.startsWith(month)) return false;
        return true;
      });
    }

    // Cálculos executivos
    const totalTrips = records.length;
    let totalKm = 0;
    let totalFuelSpent = 0;
    let totalFuelLiters = 0;

    const byVehicleMap: Record<string, { plate: string; model: string; km: number; fuelSpent: number; trips: number }> = {};
    const byDriverMap: Record<string, { name: string; km: number; fuelSpent: number; trips: number }> = {};

    for (const r of records) {
      const km = r.distanceKm || 0;
      const fuel = r.fuelSpent || 0;
      const liters = r.fuelLiters || 0;

      totalKm += km;
      totalFuelSpent += fuel;
      totalFuelLiters += liters;

      // Agrupamento por veículo
      const vKey = r.vehiclePlate || "Indefinido";
      if (!byVehicleMap[vKey]) {
        byVehicleMap[vKey] = { plate: r.vehiclePlate, model: r.vehicleModel || "", km: 0, fuelSpent: 0, trips: 0 };
      }
      byVehicleMap[vKey].km += km;
      byVehicleMap[vKey].fuelSpent += fuel;
      byVehicleMap[vKey].trips += 1;

      // Agrupamento por motorista
      const dKey = r.driverName || "Indefinido";
      if (!byDriverMap[dKey]) {
        byDriverMap[dKey] = { name: r.driverName, km: 0, fuelSpent: 0, trips: 0 };
      }
      byDriverMap[dKey].km += km;
      byDriverMap[dKey].fuelSpent += fuel;
      byDriverMap[dKey].trips += 1;
    }

    // Médias
    const avgKmPerLiter = totalFuelLiters > 0 ? Math.round((totalKm / totalFuelLiters) * 100) / 100 : 0;
    const costPerKm = totalKm > 0 ? Math.round((totalFuelSpent / totalKm) * 100) / 100 : 0;

    return c.json({
      summary: {
        totalTrips,
        totalKm: Math.round(totalKm * 10) / 10,
        totalFuelSpent: Math.round(totalFuelSpent * 100) / 100,
        totalFuelLiters: Math.round(totalFuelLiters * 10) / 10,
        avgKmPerLiter,
        costPerKm,
      },
      byVehicle: Object.values(byVehicleMap),
      byDriver: Object.values(byDriverMap),
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*                   EXPORTAÇÃO DE DADOS (CSV E JSON)                        */
/* ========================================================================= */
app.get("/api/export/csv", authMiddleware, async (c) => {
  try {
    const { month, driverId, vehicleId } = c.req.query();
    let records: ShiftRecordDoc[] = [];

    if (isDbMongo()) {
      const db = getDb();
      let query: any = {};
      if (driverId && driverId !== "all") query.driverId = driverId;
      if (vehicleId && vehicleId !== "all") query.vehicleId = vehicleId;
      if (month && month !== "all") query.startDateTime = { $regex: `^${month}` };
      records = await db.collection<ShiftRecordDoc>("records").find(query).sort({ startDateTime: 1 }).toArray();
    } else {
      records = inMemory.records.filter((r) => {
        if (driverId && driverId !== "all" && r.driverId !== driverId) return false;
        if (vehicleId && vehicleId !== "all" && r.vehicleId !== vehicleId) return false;
        if (month && month !== "all" && !r.startDateTime.startsWith(month)) return false;
        return true;
      });
      records.sort((a, b) => a.startDateTime.localeCompare(b.startDateTime));
    }

    // Montar CSV com delimitador ';' e UTF-8 BOM para abrir perfeitamente no Excel brasileiro
    const header = [
      "ID",
      "Data/Hora Inicio",
      "Data/Hora Fim",
      "Motorista",
      "Placa Veiculo",
      "Modelo Veiculo",
      "Km Inicial",
      "Km Final",
      "Km Rodado",
      "Gasto Combustivel (R$)",
      "Litros Abastecidos",
      "Posto de Combustivel",
      "Observacoes",
      "Data de Criacao",
    ].join(";");

    const rows = records.map((r) => {
      const cleanNotes = (r.notes || "").replace(/[\r\n;]+/g, " ");
      const cleanStation = (r.gasStation || "").replace(/[\r\n;]+/g, " ");
      return [
        r._id?.toString() || "",
        r.startDateTime,
        r.endDateTime,
        `"${r.driverName}"`,
        r.vehiclePlate,
        `"${r.vehicleModel}"`,
        r.startKm,
        r.endKm,
        r.distanceKm,
        r.fuelSpent.toFixed(2).replace(".", ","),
        (r.fuelLiters || 0).toFixed(2).replace(".", ","),
        `"${cleanStation}"`,
        `"${cleanNotes}"`,
        r.createdAt ? new Date(r.createdAt).toISOString() : "",
      ].join(";");
    });

    const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");
    const fileName = `frota_export_${month || "completo"}_${Date.now()}.csv`;

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.get("/api/export/json", authMiddleware, async (c) => {
  try {
    const { month } = c.req.query();
    let records: ShiftRecordDoc[] = [];

    if (isDbMongo()) {
      const db = getDb();
      let query: any = {};
      if (month && month !== "all") query.startDateTime = { $regex: `^${month}` };
      records = await db.collection<ShiftRecordDoc>("records").find(query).sort({ startDateTime: 1 }).toArray();
    } else {
      records = inMemory.records.filter((r) => !month || month === "all" || r.startDateTime.startsWith(month));
    }

    return c.json({
      exportMetadata: {
        extractedAt: new Date().toISOString(),
        totalRecords: records.length,
        filterMonth: month || "all",
      },
      records,
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*      LIMPEZA / EXPURGO DE DADOS ANTIGOS (MÊS RETRASADO)                   */
/* ========================================================================= */

// Função auxiliar para calcular o 1º dia do mês passado
function getCutoffDateMonthBeforeLast(): { cutoffDateStr: string; label: string } {
  const now = new Date();
  // Cutoff = Primeiro dia do mês passado às 00:00.
  // Qualquer registro antes dessa data pertence ao mês retrasado ou anterior!
  const firstDayOfPreviousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const yyyy = firstDayOfPreviousMonth.getFullYear();
  const mm = String(firstDayOfPreviousMonth.getMonth() + 1).padStart(2, "0");
  const dd = "01";
  const cutoffDateStr = `${yyyy}-${mm}-${dd}T00:00`;
  const label = `Anteriores a 01/${mm}/${yyyy} (Mês retrasado e históricos antigos)`;
  return { cutoffDateStr, label };
}

app.get("/api/cleanup/preview", authMiddleware, adminMiddleware, async (c) => {
  try {
    const { cutoffDateStr, label } = getCutoffDateMonthBeforeLast();
    let eligibleCount = 0;
    let sampleOldest: string | null = null;

    if (isDbMongo()) {
      const db = getDb();
      eligibleCount = await db.collection("records").countDocuments({
        startDateTime: { $lt: cutoffDateStr },
      });
      const oldest = await db.collection<ShiftRecordDoc>("records").find({ startDateTime: { $lt: cutoffDateStr } }).sort({ startDateTime: 1 }).limit(1).toArray();
      if (oldest.length > 0) sampleOldest = oldest[0].startDateTime;
    } else {
      const match = inMemory.records.filter((r) => r.startDateTime < cutoffDateStr);
      eligibleCount = match.length;
      if (match.length > 0) {
        match.sort((a, b) => a.startDateTime.localeCompare(b.startDateTime));
        sampleOldest = match[0].startDateTime;
      }
    }

    return c.json({
      cutoffDateStr,
      label,
      eligibleCount,
      oldestRecordDate: sampleOldest,
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

app.post("/api/cleanup/purge", authMiddleware, adminMiddleware, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { cutoffDateStr, label } = getCutoffDateMonthBeforeLast();
    const effectiveCutoff = body.customCutoffDate || cutoffDateStr;

    let deletedCount = 0;

    if (isDbMongo()) {
      const db = getDb();
      const res = await db.collection("records").deleteMany({
        startDateTime: { $lt: effectiveCutoff },
      });
      deletedCount = res.deletedCount;
    } else {
      const initialCount = inMemory.records.length;
      inMemory.records = inMemory.records.filter((r) => r.startDateTime >= effectiveCutoff);
      deletedCount = initialCount - inMemory.records.length;
    }

    return c.json({
      success: true,
      message: `Expurgo concluído com sucesso. ${deletedCount} registros foram excluídos permanentemente.`,
      deletedCount,
      cutoffApplied: effectiveCutoff,
      label,
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

/* ========================================================================= */
/*                     SERVIÇO DE ARQUIVOS ESTÁTICOS                         */
/* ========================================================================= */
const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

app.get("*", async (c) => {
  let path = c.req.path;
  if (path === "/" || path === "") {
    path = "/index.html";
  }

  const filePath = `./public${path}`;
  try {
    const ext = path.substring(path.lastIndexOf("."));
    const contentType = MIME_TYPES[ext] || "text/plain";
    const fileData = await Deno.readFile(filePath);

    return new Response(fileData, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": path.endsWith(".html") ? "no-cache" : "public, max-age=3600",
      },
    });
  } catch (_err) {
    // SPA fallback: se não for API nem arquivo físico existente, entrega o index.html
    try {
      const indexHtml = await Deno.readFile("./public/index.html");
      return new Response(indexHtml, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    } catch (_e) {
      return c.text("Página não encontrada", 404);
    }
  }
});

/* ========================================================================= */
/*                          INICIALIZAÇÃO DO SERVIDOR                        */
/* ========================================================================= */
const port = parseInt(Deno.env.get("PORT") || "8000", 10);

console.log("-----------------------------------------------------------------");
console.log(" 🚗 GESTÃO DE FROTAS EXECUTIVA - MOBILE FIRST");
console.log("-----------------------------------------------------------------");

// Inicializa banco de dados
await initDb();

console.log(`🚀 Servidor rodando na porta ${port}`);
console.log(`🔗 Acesso local: http://localhost:${port}`);
console.log("-----------------------------------------------------------------");

Deno.serve({ port }, app.fetch);

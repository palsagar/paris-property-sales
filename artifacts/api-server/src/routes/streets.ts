import { Router, type IRouter } from "express";
import { ListStreetsResponse } from "@workspace/api-zod";
import { salesDb } from "../lib/salesData";
import { streetList } from "../lib/salesQueries";

const router: IRouter = Router();

router.get("/streets", async (_req, res): Promise<void> => {
  const rows = await streetList(salesDb);
  res.json(ListStreetsResponse.parse({ items: rows.map(({ arr, ...street }) => ({ ...street, arrondissement: arr })) }));
});

export default router;

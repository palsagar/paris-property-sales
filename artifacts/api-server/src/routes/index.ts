import { Router, type IRouter } from "express";
import healthRouter from "./health";
import salesRouter from "./sales";
import streetsRouter from "./streets";
import geoRouter from "./geo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(salesRouter);
router.use(streetsRouter);
router.use(geoRouter);

export default router;

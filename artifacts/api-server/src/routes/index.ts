import { Router, type IRouter } from "express";
import healthRouter from "./health";
import explainitRouter from "./explainit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(explainitRouter);

export default router;

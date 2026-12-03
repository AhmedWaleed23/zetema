import { Router, type IRouter } from "express";
import healthRouter from "./health";
import reviewerRouter from "./reviewer";
import ownerMetricsRouter from "./owner-metrics";
import explainitRouter from "./explainit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(reviewerRouter);
router.use(ownerMetricsRouter);
router.use(explainitRouter);

export default router;

CREATE TABLE `tokens_conta` (
	`id` text PRIMARY KEY NOT NULL,
	`usuario_id` integer NOT NULL,
	`tipo` text NOT NULL,
	`expira_em` integer NOT NULL,
	`criado_em` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tokens_conta_usuario_idx` ON `tokens_conta` (`usuario_id`);--> statement-breakpoint
ALTER TABLE `usuarios` ADD `email_confirmado_em` integer;--> statement-breakpoint
CREATE INDEX `pedidos_usuario_idx` ON `pedidos` (`usuario_id`);--> statement-breakpoint
CREATE INDEX `pedidos_cliente_email_idx` ON `pedidos` (`cliente_email`);--> statement-breakpoint
-- Até aqui, contas só eram criadas no servidor (admin:criar), por quem responde pelo e-mail informado
UPDATE `usuarios` SET `email_confirmado_em` = unixepoch() * 1000;

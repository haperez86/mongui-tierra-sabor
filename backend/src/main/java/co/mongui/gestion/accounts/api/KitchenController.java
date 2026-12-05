package co.mongui.gestion.accounts.api;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.KitchenBoardService;

/** Cocina: el tablero de platos vivos, sin precios. Lo ven cocina y administrador. */
@RestController
@RequestMapping("/api/v1/kitchen")
class KitchenController {

    private final KitchenBoardService board;

    KitchenController(KitchenBoardService board) {
        this.board = board;
    }

    @GetMapping("/board")
    @PreAuthorize("hasAnyRole('KITCHEN', 'ADMIN')")
    KitchenBoardResponse board() {
        return KitchenBoardResponse.from(board.board());
    }
}

package co.mongui.gestion.options.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.options.application.OptionCatalog;
import co.mongui.gestion.options.application.OptionGroupService;
import co.mongui.gestion.options.application.OptionGroupService.ChoiceInput;
import co.mongui.gestion.options.application.OptionGroupService.GroupInput;
import co.mongui.gestion.options.application.OptionViews.GroupView;
import jakarta.validation.Valid;

/**
 * Option groups and choices. ADMIN only (the waiter reads the options through the product menu, not from here). Every
 * write answers with the whole group so the screen can refresh it in one step.
 */
@RestController
@RequestMapping("/api/v1")
@PreAuthorize("hasRole('ADMIN')")
class OptionController {

    private final OptionGroupService service;
    private final OptionCatalog catalog;

    OptionController(OptionGroupService service, OptionCatalog catalog) {
        this.service = service;
        this.catalog = catalog;
    }

    @GetMapping("/option-groups")
    List<GroupView> list(@RequestParam(defaultValue = "false") boolean includeInactive) {
        return catalog.adminList(includeInactive);
    }

    @PostMapping("/option-groups")
    @ResponseStatus(HttpStatus.CREATED)
    GroupView create(@Valid @RequestBody OptionRequests.Group body) {
        return catalog.adminGroup(service.create(groupInput(body)));
    }

    @PutMapping("/option-groups/{id}")
    GroupView update(@PathVariable long id, @Valid @RequestBody OptionRequests.Group body) {
        return catalog.adminGroup(service.update(id, groupInput(body)));
    }

    @PatchMapping("/option-groups/{id}/active")
    GroupView setActive(@PathVariable long id, @Valid @RequestBody OptionRequests.Active body) {
        return catalog.adminGroup(service.setActive(id, body.active()));
    }

    @PutMapping("/option-groups/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reorder(@Valid @RequestBody OptionRequests.Order body) {
        service.reorder(body.ids());
    }

    @PostMapping("/option-groups/{id}/choices")
    @ResponseStatus(HttpStatus.CREATED)
    GroupView addChoice(@PathVariable long id, @Valid @RequestBody OptionRequests.Choice body) {
        return catalog.adminGroup(service.addChoice(id, choiceInput(body)));
    }

    @PutMapping("/option-groups/{id}/choices/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reorderChoices(@PathVariable long id, @Valid @RequestBody OptionRequests.Order body) {
        service.reorderChoices(id, body.ids());
    }

    @PutMapping("/option-choices/{id}")
    GroupView updateChoice(@PathVariable long id, @Valid @RequestBody OptionRequests.Choice body) {
        return catalog.adminGroup(service.updateChoice(id, choiceInput(body)));
    }

    /** One-tap "Agotado": {@code available=false} marks the option sold out without deleting it. */
    @PatchMapping("/option-choices/{id}/available")
    GroupView setAvailable(@PathVariable long id, @Valid @RequestBody OptionRequests.Available body) {
        return catalog.adminGroup(service.setChoiceAvailable(id, body.available()));
    }

    @PatchMapping("/option-choices/{id}/active")
    GroupView setChoiceActive(@PathVariable long id, @Valid @RequestBody OptionRequests.Active body) {
        return catalog.adminGroup(service.setChoiceActive(id, body.active()));
    }

    private static GroupInput groupInput(OptionRequests.Group b) {
        return new GroupInput(b.name(), b.required(), b.multiple(), b.minSelect(), b.maxSelect());
    }

    private static ChoiceInput choiceInput(OptionRequests.Choice b) {
        return new ChoiceInput(b.name(), b.extraPrice(), b.inventoryItemId(), b.unitsPerSale());
    }
}
